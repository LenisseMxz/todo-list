import { Taskbox } from "./taskbox.js";
import { Task } from "./task.js";
import {
  saveTask, loadTasks, eraseTask, syncPendingTasks,
  getLastUser, setLastUser, clearLastUser
} from "./taskstorage.js";
import { supabase } from "./supabase.js";

// Registro del Service Worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", async () => {
    
    // 1. Desregistrar SW de orígenes viejos (túneles anteriores)
    const regs = await navigator.serviceWorker.getRegistrations();
    for (const reg of regs) {
      const swUrl = reg.active?.scriptURL || reg.installing?.scriptURL || reg.waiting?.scriptURL;
      if (swUrl && !swUrl.startsWith(location.origin)) {
        await reg.unregister();
      }
    }

    // 2. Registrar el actual
    try {
      await navigator.serviceWorker.register("./sw.js", { scope: "./" });
      console.log("Service Worker registrado");
    } catch (err) {
      console.error("Error al registrar SW:", err);
    }
  });
}

// Pide al navegador que no borre el almacenamiento por falta de espacio
if (navigator.storage?.persist) {
  navigator.storage.persist().catch(() => {});
}

let myTaskbox = new Taskbox();
let currentUser = null;

const tasksContainer = document.getElementById("tasks");
const authView = document.getElementById("auth-view");
const appView = document.getElementById("app-view");

// Convierte un username a un correo derivado único
function usernameToEmail(username) {
    return `${username.trim().toLowerCase()}@todoapp.local`;
}

// Cambio de vistas
function showView(view) {
    authView.hidden = view !== "auth";
    appView.hidden = view !== "app";
}

// Render de tareas
function renderTasks() {
    tasksContainer.innerHTML = "";
    myTaskbox.tasks.forEach(task => {
        const div = document.createElement("div");
        const taskLabel = document.createElement("label");
        const btnDelete = document.createElement("button");

        taskLabel.textContent = task.taskTitle;
        btnDelete.textContent = "x";

        btnDelete.addEventListener("click", async () => {
            myTaskbox.deleteTask(task);
            await eraseTask(task, currentUser.id);
            div.remove();
        });

        div.appendChild(taskLabel);
        div.appendChild(btnDelete);
        tasksContainer.appendChild(div);
    });
}

// Login
document.getElementById("btn-login").addEventListener("click", async () => {
    const username = document.getElementById("auth-username").value;
    const password = document.getElementById("auth-password").value;
    const email = usernameToEmail(username);

    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) alert("Usuario o contraseña incorrectos");
});

// Registro
document.getElementById("btn-signup").addEventListener("click", async () => {
    try {
        const username = document.getElementById("auth-username").value;
        const password = document.getElementById("auth-password").value;
        const email = usernameToEmail(username);

        const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: { data: { username } }
        });

        if (error) {
            if (error.message.includes("already") || error.message.includes("existe")) {
                alert("Ese nombre de usuario ya existe");
            } else {
                alert("Error al crear cuenta: " + error.message);
            }
            return;
        }

        if (data.session) {
            showView("app");
            loadTasksForUser();
        }
    } catch (e) {
        alert("Excepción: " + e.message)
    }
});

// Escuchar cambios de sesión
supabase.auth.onAuthStateChange(async (event, session) => {
    console.log("AUTH EVENT:", event, session?.user?.email);

    // Hay sesión válida
    if (session?.user) {
        currentUser = session.user;
        await setLastUser(currentUser.id);
        showView("app");
        await syncPendingTasks(currentUser.id);
        await loadTasksForUser();
        return;
    }

    // Cierre de sesión explícito
    if (event === "SIGNED_OUT") {
        currentUser = null;
        await clearLastUser();
        showView("auth");
        myTaskbox.tasks = [];
        renderTasks();
        return;
    }

    // Sin sesión al arrancar (ej. se borró localStorage) y sin red:
    // mostrar las tareas del último usuario guardadas en IndexedDB
    const savedId = await getLastUser();
    if (!navigator.onLine && savedId) {
        currentUser = { id: savedId };
        showView("app");
        await loadTasksForUser();
    } else {
        currentUser = null;
        showView("auth");
        myTaskbox.tasks = [];
        renderTasks();
    }
});

// Cargar tareas del usuario
async function loadTasksForUser() {
    const tasks = await loadTasks(currentUser.id);
    myTaskbox.tasks = tasks.map(task => new Task(task.title));
    renderTasks();
}

// Botón de añadir tarea
document.getElementById("btn-add").addEventListener("click", async () => {
    if (!currentUser) return;

    const inputTask = document.getElementById("input-task");
    const task = new Task(inputTask.value);

    myTaskbox.addTask(task);
    await saveTask(task, currentUser.id);
    renderTasks();
    inputTask.value = "";
});

document.getElementById("btn-logout").addEventListener("click", async () => {
    await clearLastUser();
    await supabase.auth.signOut();
});

// Al volver la conexión
window.addEventListener("online", async () => {
    if (!currentUser) return;

    // Si estábamos en modo offline sin sesión, hay que volver a iniciar sesión
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
        currentUser = null;
        showView("auth");
        return;
    }

    await syncPendingTasks(currentUser.id);
    await loadTasksForUser();
});