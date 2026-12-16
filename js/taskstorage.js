import { supabase } from './supabase.js';
import { kvGet, kvSet, kvDel } from './idb.js';

const CACHE_KEY = 'tasks_cache';
const PENDING_KEY = 'tasks_pending_sync';
const PENDING_DELETE_KEY = 'tasks_pending_delete';
const LAST_USER_KEY = 'last_user_id';

// --- Último usuario (para abrir offline sin sesión) ---
export const getLastUser = () => kvGet(LAST_USER_KEY);
export const setLastUser = id => kvSet(LAST_USER_KEY, id);
export const clearLastUser = () => kvDel(LAST_USER_KEY);

// Guarda las tareas
export async function saveTask(task, userId) {
    if (!navigator.onLine) {
        await addToPendingQueue(task.taskTitle, userId);
        return;
    }

    const { error } = await supabase
        .from('tasks')
        .insert([{ title: task.taskTitle, user_id: userId }]);

    if (error) {
        console.error('Error saving the tasks:', error);
        await addToPendingQueue(task.taskTitle, userId);
    } else {
        console.log('Task saved:', task.taskTitle);
        await addToCache(task.taskTitle, userId);
    }
}

// Devuelve las tareas del usuario
export async function loadTasks(userId) {
    if (!navigator.onLine) {
        return await getOfflineTasks(userId);
    }

    const { data, error } = await supabase
        .from('tasks')
        .select('*')
        .eq('user_id', userId);

    if (error) {
        console.error('Error loading the tasks:', error);
        return await getOfflineTasks(userId);
    }

    const tasks = data || [];
    await saveCachedTasks(tasks, userId);
    return tasks;
}

async function getOfflineTasks(userId) {
    const cached = await getCachedTasks(userId);
    const pending = await getPendingQueue(userId);
    return cached.concat(pending.map(title => ({ title })));
}

// Borra la tarea
export async function eraseTask(task, userId) {
    if (!navigator.onLine) {
        const wasPending = await removeFromPendingQueue(task.taskTitle, userId);

        if (!wasPending) {
            await addToPendingDeleteQueue(task.taskTitle, userId);
        }

        await removeFromCache(task.taskTitle, userId);
        return;
    }

    const { error } = await supabase
        .from('tasks')
        .delete()
        .eq('title', task.taskTitle)
        .eq('user_id', userId);

    if (error) {
        console.error('Error deleting task:', error);
    } else {
        await removeFromCache(task.taskTitle, userId);
    }
}

// Sincroniza inserciones y eliminaciones pendientes creadas offline
export async function syncPendingTasks(userId) {
    if (!navigator.onLine) return;

    const pendingInserts = await getPendingQueue(userId);
    const pendingDeletes = await getPendingDeleteQueue(userId);

    if (pendingInserts.length > 0) {
        const { error } = await supabase
            .from('tasks')
            .insert(pendingInserts.map(title => ({ title, user_id: userId })));

        if (error) {
            console.error('Error syncing pending inserts:', error);
        } else {
            await kvDel(`${PENDING_KEY}_${userId}`);
            console.log('Pending inserts synced:', pendingInserts);
        }
    }

    if (pendingDeletes.length > 0) {
        const { error } = await supabase
            .from('tasks')
            .delete()
            .in('title', pendingDeletes)
            .eq('user_id', userId);

        if (error) {
            console.error('Error syncing pending deletes:', error);
        } else {
            await kvDel(`${PENDING_DELETE_KEY}_${userId}`);
            console.log('Pending deletes synced:', pendingDeletes);
        }
    }
}

// --- Helpers de caché (por usuario) ---
const saveCachedTasks = (tasks, userId) => kvSet(`${CACHE_KEY}_${userId}`, tasks);

async function getCachedTasks(userId) {
    return (await kvGet(`${CACHE_KEY}_${userId}`)) || [];
}

async function removeFromCache(title, userId) {
    const cached = await getCachedTasks(userId);
    await saveCachedTasks(cached.filter(t => t.title !== title), userId);
}

async function addToCache(title, userId) {
    const cached = await getCachedTasks(userId);
    if (!cached.some(t => t.title === title)) {
        cached.push({ title });
        await saveCachedTasks(cached, userId);
    }
}

// --- Cola de inserciones (por usuario) ---
async function getPendingQueue(userId) {
    return (await kvGet(`${PENDING_KEY}_${userId}`)) || [];
}

async function addToPendingQueue(title, userId) {
    const pending = await getPendingQueue(userId);
    pending.push(title);
    await kvSet(`${PENDING_KEY}_${userId}`, pending);
}

async function removeFromPendingQueue(title, userId) {
    const pending = await getPendingQueue(userId);
    const filtered = pending.filter(t => t !== title);
    await kvSet(`${PENDING_KEY}_${userId}`, filtered);
    return filtered.length !== pending.length;
}

// --- Cola de eliminaciones (por usuario) ---
async function getPendingDeleteQueue(userId) {
    return (await kvGet(`${PENDING_DELETE_KEY}_${userId}`)) || [];
}

async function addToPendingDeleteQueue(title, userId) {
    const pending = await getPendingDeleteQueue(userId);
    pending.push(title);
    await kvSet(`${PENDING_DELETE_KEY}_${userId}`, pending);
}

// --- Limpieza del caché del usuario ---
export async function clearUserCache(userId) {
    await kvDel(`${CACHE_KEY}_${userId}`);
    await kvDel(`${PENDING_KEY}_${userId}`);
    await kvDel(`${PENDING_DELETE_KEY}_${userId}`);
}