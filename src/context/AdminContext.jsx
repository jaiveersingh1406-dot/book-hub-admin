import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { BOOKS, CATEGORIES, DEMO_ACCOUNTS } from '../data/books'
import { deleteBookFile, listBookFiles } from '../lib/bookFiles'
import { fetchSharedState, saveSharedState, subscribeSharedState, syncUrl } from '../lib/sync'

const AdminContext = createContext(null)
const AUTH_KEY = 'bookverse-admin-session'

const defaultState = {
  books: BOOKS,
  categories: CATEGORIES,
  orders: [],
  users: [],
  purchases: [],
  subscribers: [],
}

function normalizeState(saved) {
  if (!saved || typeof saved !== 'object') return defaultState
  return {
    ...defaultState,
    ...saved,
    books: saved.books?.length ? saved.books : BOOKS,
    categories: saved.categories?.length ? saved.categories : CATEGORIES,
  }
}

function slugify(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

function readSession() {
  try {
    return JSON.parse(sessionStorage.getItem(AUTH_KEY) || 'null')
  } catch {
    return null
  }
}

export function AdminProvider({ children }) {
  const [state, setState] = useState(defaultState)
  const [connected, setConnected] = useState(false)
  const [session, setSession] = useState(readSession)
  const stateRef = useRef(state)
  stateRef.current = state

  // One shared data source for both websites. The admin only patches the
  // catalog/orders/users keys so a reader's cart and progress are never lost.
  useEffect(() => {
    let alive = true
    ;(async () => {
      const remote = await fetchSharedState()
      if (!alive) return
      if (remote?.state) {
        setState(normalizeState(remote.state))
      } else {
        await saveSharedState(stateRef.current)
      }
      setConnected(true)
    })()

    const unsubscribe = subscribeSharedState((remote) => {
      if (!remote) return
      setState(normalizeState(remote))
    })

    return () => {
      alive = false
      unsubscribe()
    }
  }, [])

  const patch = (partial) => {
    stateRef.current = { ...stateRef.current, ...partial }
    setState(stateRef.current)
    saveSharedState(partial, { patch: true })
  }

  const login = ({ email, password }) => {
    const clean = email.trim().toLowerCase()
    const demo = Object.values(DEMO_ACCOUNTS).find(
      (account) => account.email === clean && account.password === password && account.role === 'admin',
    )
    const local = stateRef.current.users.find(
      (account) => account.email === clean && account.password === password && account.role === 'admin',
    )
    const found = demo || local
    if (!found) throw new Error('Admin access only. Try admin@bookverse.com / admin123')
    const next = {
      name: found.name,
      email: found.email,
      role: 'admin',
      initials: found.initials || found.name.slice(0, 2).toUpperCase(),
    }
    sessionStorage.setItem(AUTH_KEY, JSON.stringify(next))
    setSession(next)
    return next
  }

  const logout = () => {
    sessionStorage.removeItem(AUTH_KEY)
    setSession(null)
  }

  const addBook = (data) => {
    const slug = slugify(data.title) || `book-${Date.now()}`
    const book = {
      ...data,
      id: slug,
      slug,
      price: Number(data.price) || 0,
      mrp: Number(data.mrp || data.price) || 0,
      rating: Number(data.rating || 4.5),
      ratings: Number(data.ratings || 0),
      pages: Number(data.pages || 250),
      stock: Number(data.stock || 50),
      sales: 0,
      published: Number(data.published || new Date().getFullYear()),
      accent: data.accent || '#8b5cf6',
      authorBio: data.authorBio || 'An author featured in the Bookverse collection.',
      language: 'English',
      format: 'eBook',
      printLength: `${data.pages || 250} pages`,
      publisher: 'Bookverse Press',
    }
    patch({ books: [book, ...stateRef.current.books] })
    return book
  }

  const updateBook = (id, changes) => {
    patch({ books: stateRef.current.books.map((book) => (book.id === id ? { ...book, ...changes } : book)) })
  }

  const deleteBook = async (id) => {
    await deleteBookFile(id).catch(() => {})
    const current = stateRef.current
    patch({
      books: current.books.filter((book) => book.id !== id),
      cart: (current.cart || []).filter((item) => item.id !== id),
      wishlist: (current.wishlist || []).filter((bookId) => bookId !== id),
    })
  }

  const updateOrderStatus = (orderId, status) => {
    patch({ orders: stateRef.current.orders.map((order) => (order.id === orderId ? { ...order, status } : order)) })
  }

  const deleteOrder = (orderId) => {
    patch({ orders: stateRef.current.orders.filter((order) => order.id !== orderId) })
  }

  const addCategory = (category) => {
    if (!category?.name?.trim()) return
    const exists = stateRef.current.categories.some(
      (item) => item.name.toLowerCase() === category.name.trim().toLowerCase(),
    )
    if (exists) return
    patch({ categories: [...stateRef.current.categories, category] })
  }

  const removeCategory = (name) => {
    patch({ categories: stateRef.current.categories.filter((category) => category.name !== name) })
  }

  const attachBookFile = (bookId, meta) => {
    patch({
      books: stateRef.current.books.map((book) => (book.id === bookId ? { ...book, hasFile: true, ...meta } : book)),
    })
  }

  const detachBookFile = (bookId) => {
    patch({
      books: stateRef.current.books.map((book) => {
        if (book.id !== bookId) return book
        const next = { ...book }
        ;['hasFile', 'fileName', 'fileType', 'fileSize', 'pageCount', 'sourceLabel', 'uploadedAt'].forEach(
          (key) => delete next[key],
        )
        return next
      }),
    })
  }

  const updateUserRole = (email, role) => {
    patch({ users: stateRef.current.users.map((user) => (user.email === email ? { ...user, role } : user)) })
  }

  const deleteUser = (email) => {
    patch({ users: stateRef.current.users.filter((user) => user.email !== email) })
  }

  const exportStore = () => JSON.stringify(stateRef.current, null, 2)

  const importStore = (json) => {
    const parsed = typeof json === 'string' ? JSON.parse(json) : json
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.books)) {
      throw new Error('That file does not contain Bookverse data')
    }
    const next = normalizeState(parsed)
    stateRef.current = next
    setState(next)
    saveSharedState(next)
  }

  const resetStore = async () => {
    try {
      const records = await listBookFiles()
      await Promise.all(records.map((record) => deleteBookFile(record.bookId)))
    } catch {
      // IndexedDB may be unavailable — still reset the shared store.
    }
    stateRef.current = defaultState
    setState(defaultState)
    saveSharedState(defaultState)
  }

  const value = {
    ...state,
    user: session,
    connected,
    apiUrl: syncUrl(),
    login,
    logout,
    addBook,
    updateBook,
    deleteBook,
    updateOrderStatus,
    deleteOrder,
    addCategory,
    removeCategory,
    attachBookFile,
    detachBookFile,
    updateUserRole,
    deleteUser,
    exportStore,
    importStore,
    resetStore,
  }

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>
}

export function useAdmin() {
  const context = useContext(AdminContext)
  if (!context) throw new Error('useAdmin must be used inside AdminProvider')
  return context
}
