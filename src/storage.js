let store
function database() {
  return (store ??= new Promise((resolve, reject) => {
    const req = indexedDB.open('voidfront2', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('data')
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  }))
}
async function access(key, put, value) {
  const db = await database()
  return new Promise((resolve, reject) => {
    const tx = db.transaction('data', put ? 'readwrite' : 'readonly')
    const data = tx.objectStore('data')
    const rq = put ? (value === null ? data.delete(key) : data.put(value, key)) : data.get(key)
    tx.oncomplete = () => resolve(rq.result)
    tx.onabort = tx.onerror = () => reject(tx.error || new Error('Storage unavailable'))
  })
}
export const retrieve = (key) => access(key, false)
export const persist = (key, value) => access(key, true, value)
