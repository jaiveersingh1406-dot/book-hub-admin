import { useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowUpRight,
  BookOpen,
  BookPlus,
  Boxes,
  Check,
  CheckCircle2,
  ChevronDown,
  Database,
  DollarSign,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  ImagePlus,
  Info,
  LayoutDashboard,
  Loader2,
  LogOut,
  Package,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
  Users,
  X,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { useAdmin } from '../context/AdminContext'
import { formatPrice } from '../data/books'
import { deleteBookFile, parseBookFile, parsePastedText, saveBookFile } from '../lib/bookFiles'

const STORE_URL = import.meta.env.VITE_STORE_URL || 'http://127.0.0.1:5173'
const ADMIN_URL = import.meta.env.VITE_ADMIN_URL || 'http://127.0.0.1:5174'

const TABS = [
  { id: 'inventory', label: 'Inventory', icon: LayoutDashboard },
  { id: 'pricing', label: 'Pricing', icon: DollarSign },
  { id: 'library', label: 'Library files', icon: FileUp },
  { id: 'orders', label: 'Orders', icon: Package },
  { id: 'categories', label: 'Categories', icon: Boxes },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'system', label: 'System', icon: ShieldCheck },
]

const EMPTY_BOOK = {
  title: '',
  author: '',
  category: 'Fiction',
  price: 399,
  mrp: 699,
  rating: 4.5,
  ratings: 0,
  pages: 280,
  published: 2026,
  cover: '',
  accent: '#8b5cf6',
  tag: 'New',
  description: '',
  hook: '',
  authorBio: '',
  stock: 50,
  featured: false,
  trending: false,
  bestseller: false,
  newArrival: true,
}

function slugify(value) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || `book-${Date.now()}`
}

export default function AdminConsole() {
  const {
    books, categories, orders, users, user,
    addBook, updateBook, deleteBook, addCategory, removeCategory,
    updateOrderStatus, deleteOrder, updateUserRole, deleteUser,
    attachBookFile, detachBookFile, exportStore, importStore, resetStore, logout, connected,
  } = useAdmin()

  const [tab, setTab] = useState('inventory')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null) // null | 'new' | bookId
  const [form, setForm] = useState(EMPTY_BOOK)
  const [uploading, setUploading] = useState(false)
  const [uploadStatus, setUploadStatus] = useState('')
  const [pasteMode, setPasteMode] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [priceBookId, setPriceBookId] = useState('')
  const [priceValue, setPriceValue] = useState('')
  const [mrpValue, setMrpValue] = useState('')
  const [bulkPercent, setBulkPercent] = useState('')
  const [bulkCategory, setBulkCategory] = useState('All')
  const importRef = useRef(null)

  const filteredBooks = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return books
    return books.filter((book) =>
      [book.title, book.author, book.category, book.id].some((value) => String(value).toLowerCase().includes(term)),
    )
  }, [books, query])

  const totalRevenue = orders.reduce((sum, order) => sum + order.total, 0)
  const fileCount = books.filter((book) => book.hasFile).length

  const openNew = () => {
    setForm(EMPTY_BOOK)
    setEditing('new')
    setUploadStatus('')
    setPasteMode(false)
    setPasteText('')
  }

  const openEdit = (book) => {
    setForm({ ...EMPTY_BOOK, ...book })
    setEditing(book.id)
    setUploadStatus('')
    setPasteMode(false)
    setPasteText('')
  }

  const closeEditor = () => {
    setEditing(null)
    setForm(EMPTY_BOOK)
    setUploadStatus('')
    setPasteMode(false)
    setPasteText('')
  }

  const setField = (field, value) => setForm((prev) => ({ ...prev, [field]: value }))

  const handleCover = (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => setField('cover', reader.result)
    reader.readAsDataURL(file)
  }

  const targetId = () => (editing === 'new' ? slugify(form.title) : editing)

  const ingest = async (bookId, parsed) => {
    await saveBookFile({ bookId, ...parsed.meta, pages: parsed.pages })
    attachBookFile(bookId, { ...parsed.meta, pages: parsed.pageCount })
    setForm((prev) => ({ ...prev, pages: parsed.pageCount, hasFile: true, ...parsed.meta }))
  }

  const runUpload = async (file, bookId) => {
    if (!bookId) {
      toast.error('Add a title first, then attach its reading file')
      return
    }
    setUploading(true)
    setUploadStatus('Reading file…')
    try {
      const parsed = await parseBookFile(file, setUploadStatus)
      await ingest(bookId, parsed)
      setUploadStatus(`Ready · ${parsed.meta.pageCount} pages — click Done to save`)
      toast.success('Reading file parsed. Click Done to save the book.')
    } catch (error) {
      setUploadStatus('')
      toast.error(error.message || 'Could not read that file')
    } finally {
      setUploading(false)
    }
  }

  const handleFileInput = (event, bookId = targetId()) => {
    const file = event.target.files?.[0]
    if (!file) return
    runUpload(file, bookId)
    event.target.value = ''
  }

  const handlePaste = async () => {
    const bookId = targetId()
    if (!bookId) {
      toast.error('Add a title first, then paste the text')
      return
    }
    setUploading(true)
    setUploadStatus('Building pages…')
    try {
      const parsed = await parsePastedText({ title: form.title, author: form.author, text: pasteText })
      await ingest(bookId, parsed)
      setUploadStatus(`Ready · ${parsed.meta.pageCount} pages — click Done to save`)
      setPasteMode(false)
      setPasteText('')
    } catch (error) {
      setUploadStatus('')
      toast.error(error.message || 'Could not save the pasted text')
    } finally {
      setUploading(false)
    }
  }

  const removeFile = async (book) => {
    if (!window.confirm(`Remove the reading file for “${book.title}”?`)) return
    await deleteBookFile(book.id).catch(() => {})
    detachBookFile(book.id)
    toast.success('Reading file removed')
  }

  /* ---------- COMPLETE BOOK CRUD ---------- */
  const saveBook = (event) => {
    event.preventDefault()
    if (!form.title.trim() || !form.author.trim()) {
      toast.error('Title and author are required')
      return
    }
    const payload = {
      ...form,
      id: slugify(form.title),
      price: Number(form.price) || 0,
      mrp: Number(form.mrp) || Number(form.price) || 0,
      rating: Number(form.rating) || 4.5,
      ratings: Number(form.ratings) || 0,
      pages: Number(form.pages) || 250,
      published: Number(form.published) || new Date().getFullYear(),
      stock: Number(form.stock) || 0,
      cover: form.cover || '/covers/the-midnight-library.jpg',
      description: form.description || `A ${form.category.toLowerCase()} title by ${form.author}, curated for Bookverse readers.`,
      hook: form.hook || 'A story worth getting lost in.',
      authorBio: form.authorBio || `${form.author} is a featured Bookverse author.`,
    }
    if (editing === 'new') {
      addBook(payload)
      toast.success(`“${payload.title}” inserted into the catalog`)
    } else {
      updateBook(editing, payload)
      toast.success(`“${payload.title}” updated`)
    }
    closeEditor()
  }

  const handleDelete = (book) => {
    if (!window.confirm(`DELETE “${book.title}”? This removes it from the catalog, cart and wishlist.`)) return
    deleteBook(book.id)
    toast.success(`“${book.title}” deleted`)
  }

  /* ---------- PRICE OPERATIONS ---------- */
  const insertPrice = () => {
    const book = books.find((item) => item.id === priceBookId)
    const price = Number(priceValue)
    const mrp = Number(mrpValue) || price
    if (!book || !Number.isFinite(price) || price < 0) {
      toast.error('Select a book and enter a valid price')
      return
    }
    updateBook(book.id, { price, mrp: Math.max(mrp, price) })
    toast.success(`Price set: ${book.title} → ${formatPrice(price)}`)
    setPriceBookId('')
    setPriceValue('')
    setMrpValue('')
  }

  const saveRowPrice = (book, price, mrp) => {
    const nextPrice = Number(price)
    const nextMrp = Number(mrp) || nextPrice
    if (!Number.isFinite(nextPrice) || nextPrice < 0) {
      toast.error('Enter a valid price')
      return
    }
    updateBook(book.id, { price: nextPrice, mrp: Math.max(nextMrp, nextPrice) })
    toast.success(`Price done for “${book.title}”`)
  }

  const applyBulk = () => {
    const percent = Number(bulkPercent)
    if (!Number.isFinite(percent) || percent === 0) {
      toast.error('Enter a percentage (e.g. 10 or -10)')
      return
    }
    const targets = books.filter((book) => bulkCategory === 'All' || book.category === bulkCategory)
    targets.forEach((book) => {
      updateBook(book.id, { price: Math.max(1, Math.round(book.price * (1 + percent / 100))) })
    })
    toast.success(`${percent > 0 ? 'Increased' : 'Reduced'} prices for ${targets.length} books by ${Math.abs(percent)}%`)
    setBulkPercent('')
  }

  /* ---------- SYSTEM ---------- */
  const handleExport = () => {
    const blob = new Blob([exportStore()], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'bookverse-data.json'
    link.click()
    URL.revokeObjectURL(url)
    toast.success('Data exported')
  }

  const handleImport = (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    file.text()
      .then((text) => { importStore(text); toast.success('Data imported') })
      .catch((error) => toast.error(error.message || 'Could not import that file'))
    event.target.value = ''
  }

  const handleReset = async () => {
    if (!window.confirm('Reset ALL demo data? This removes books, orders, users and uploaded reading files.')) return
    await resetStore()
    toast.success('Everything reset')
  }

  const openNewWindow = () => {
    window.open(ADMIN_URL, '_blank', 'noopener,noreferrer')
  }

  return (
    <div className="min-h-screen bg-[#05060d] pb-24 text-white">
      {/* Console header */}
      <div className="sticky top-0 z-30 border-b border-white/[0.07] bg-[#070912]/90 backdrop-blur-xl">
        <div className="container-wide flex h-16 flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid h-9 w-9 place-items-center rounded-xl border border-gold/25 bg-gold/[0.08] text-gold">
              <LayoutDashboard size={17} />
            </span>
            <div>
              <p className="font-display text-[13px] font-bold tracking-[-0.02em] text-white">BOOKVERSE <span className="text-gold">/ CONSOLE</span></p>
              <p className="text-[9px] uppercase tracking-[0.16em] text-white/30">Book CRUD · Pricing · Library</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className={`hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[9px] font-bold uppercase tracking-wider md:flex ${connected ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-rose-400'}`} />
              {connected ? 'Synced to store' : 'Offline'}
            </span>
            <button onClick={openNewWindow} className="btn btn-outline btn-sm"><ExternalLink size={13} /> New window</button>
            <a href={STORE_URL} target="_blank" rel="noopener,noreferrer" className="btn btn-ghost btn-sm hidden sm:inline-flex">Main store ↗</a>
            <button onClick={() => { logout(); toast.success('Signed out') }} className="icon-btn h-9 w-9" aria-label="Sign out"><LogOut size={15} /></button>
          </div>
        </div>
        <div className="container-wide flex gap-2 overflow-x-auto pb-3 no-scrollbar">
          {TABS.map((item) => (
            <button key={item.id} onClick={() => setTab(item.id)} className={`chip shrink-0 gap-2 ${tab === item.id ? 'active' : ''}`}>
              <item.icon size={12} /> {item.label}
            </button>
          ))}
        </div>
      </div>

      <div className="container-wide pt-7">
        <div className="mb-7 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="eyebrow">Control center</p>
            <h1 className="mt-3 font-display text-3xl font-semibold tracking-[-0.04em] md:text-4xl">Complete book management.</h1>
            <p className="mt-2 text-[12px] text-white/40">Insert, update, delete and re-price titles. Everything is connected to the live store instantly.</p>
          </div>
          <button onClick={openNew} className="btn btn-gold"><Plus size={15} /> Insert new book</button>
        </div>

        <div className="mb-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Stat icon={BookPlus} label="Total books" value={books.length} color="#e8b86d" />
          <Stat icon={DollarSign} label="Catalog revenue" value={formatPrice(totalRevenue)} color="#64d8c4" />
          <Stat icon={FileUp} label="Reading files" value={fileCount} color="#a78bfa" />
          <Stat icon={ShoppingBag} label="Orders" value={orders.length} color="#6ea8ff" />
        </div>

        {/* ---------------- INVENTORY / FULL CRUD ---------------- */}
        {tab === 'inventory' && (
          <div className="glass rounded-3xl p-5 md:p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold">Inventory</h2>
                <p className="mt-1 text-[11px] text-white/35">{filteredBooks.length} of {books.length} titles · insert / read / update / delete.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-4 py-2">
                  <Search size={14} className="text-white/30" />
                  <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title, author, id..." className="w-44 bg-transparent text-[11px] outline-none placeholder:text-white/25 sm:w-60" />
                </div>
                <button onClick={openNew} className="btn btn-gold btn-sm"><Plus size={13} /> Insert</button>
              </div>
            </div>

            <div className="mt-6 overflow-x-auto">
              <table className="admin-table min-w-[1080px]">
                <thead>
                  <tr>
                    <th>Book</th>
                    <th>Category</th>
                    <th>Price</th>
                    <th>MRP</th>
                    <th>Stock</th>
                    <th>Rating</th>
                    <th>Reading file</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredBooks.map((book) => (
                    <tr key={book.id}>
                      <td>
                        <div className="flex items-center gap-3">
                          <img src={book.cover} alt="" className="h-12 w-8 rounded-[2px] object-cover" />
                          <div className="max-w-[220px]">
                            <p className="truncate font-semibold text-white/85">{book.title}</p>
                            <p className="truncate text-[9px] text-white/30">{book.author} · {book.id}</p>
                          </div>
                        </div>
                      </td>
                      <td><span className="text-white/55">{book.category}</span></td>
                      <td><span className="font-semibold text-champagne">{formatPrice(book.price)}</span></td>
                      <td><span className="text-white/30 line-through">{formatPrice(book.mrp)}</span></td>
                      <td><span className="text-white/55">{book.stock ?? 0}</span></td>
                      <td><span className="text-white/60">{Number(book.rating).toFixed(1)}</span></td>
                      <td>
                        {book.hasFile ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-1 text-[8px] font-bold text-emerald-300"><CheckCircle2 size={10} /> {book.pageCount || 'Ready'}</span>
                        ) : <span className="text-[9px] text-white/25">Companion</span>}
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <button onClick={() => openEdit(book)} className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-white/50 hover:border-gold/30 hover:text-gold" aria-label={`Edit ${book.title}`}><Pencil size={13} /></button>
                          <button onClick={() => handleDelete(book)} className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-white/50 hover:border-rose-400/30 hover:text-rose-300" aria-label={`Delete ${book.title}`}><Trash2 size={13} /></button>
                          <a href={`${STORE_URL}/book/${book.id}`} target="_blank" rel="noopener,noreferrer" className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-white/50 hover:border-white/25 hover:text-white" aria-label={`View ${book.title}`}><ArrowUpRight size={13} /></a>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {filteredBooks.length === 0 && (
                    <tr><td colSpan={8} className="py-10 text-center text-white/35">No books found.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ---------------- PRICING ---------------- */}
        {tab === 'pricing' && (
          <div className="space-y-6">
            <div className="glass rounded-3xl p-6">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-2xl border border-gold/15 bg-gold/[0.07] text-gold"><Tag size={17} /></span>
                <div>
                  <h2 className="font-display text-lg font-semibold">Quick price insert</h2>
                  <p className="mt-1 text-[11px] text-white/35">Pick a book, set its price and MRP, then press Done.</p>
                </div>
              </div>
              <div className="mt-6 grid gap-3 md:grid-cols-[1.6fr_0.8fr_0.8fr_auto] md:items-end">
                <label className="block">
                  <span className="label">Book</span>
                  <select value={priceBookId} onChange={(event) => setPriceBookId(event.target.value)} className="field">
                    <option value="">Select a book…</option>
                    {books.map((book) => <option key={book.id} value={book.id}>{book.title} — {book.author}</option>)}
                  </select>
                </label>
                <Field label="Price (₹)" type="number" value={priceValue} onChange={setPriceValue} placeholder="299" />
                <Field label="MRP (₹)" type="number" value={mrpValue} onChange={setMrpValue} placeholder="599" />
                <button onClick={insertPrice} className="btn btn-gold h-[42px]"><Check size={14} /> Done</button>
              </div>
            </div>

            <div className="glass rounded-3xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-semibold">Price manager</h2>
                  <p className="mt-1 text-[11px] text-white/35">Edit any price inline and confirm with Done.</p>
                </div>
                <div className="flex flex-wrap items-end gap-2">
                  <select value={bulkCategory} onChange={(event) => setBulkCategory(event.target.value)} className="field w-auto min-w-[130px] py-2">
                    <option value="All">All categories</option>
                    {categories.map((category) => <option key={category.name} value={category.name}>{category.name}</option>)}
                  </select>
                  <input value={bulkPercent} onChange={(event) => setBulkPercent(event.target.value)} type="number" placeholder="±%" className="field w-24 py-2" />
                  <button onClick={applyBulk} className="btn btn-outline btn-sm h-[38px]"><TrendingUp size={13} /> Apply</button>
                </div>
              </div>
              <div className="mt-6 overflow-x-auto">
                <table className="admin-table min-w-[680px]">
                  <thead><tr><th>Book</th><th>Category</th><th>Price</th><th>MRP</th><th>Discount</th><th>Action</th></tr></thead>
                  <tbody>
                    {books.map((book) => (
                      <PriceRow key={book.id} book={book} onDone={saveRowPrice} />
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ---------------- LIBRARY FILES ---------------- */}
        {tab === 'library' && (
          <div className="space-y-6">
            <div className="grid gap-4 md:grid-cols-3">
              <Hint icon={FileText} title="TXT" text="Chapters detected automatically, split into readable pages." color="#64d8c4" />
              <Hint icon={BookOpen} title="EPUB" text="DRM-free files unpacked into the reader page by page." color="#a78bfa" />
              <Hint icon={FileUp} title="PDF" text="Text-based PDFs extracted page by page. No scans." color="#e8b86d" />
            </div>
            <div className="glass rounded-3xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-semibold">Reading files</h2>
                  <p className="mt-1 text-[11px] text-white/35">{fileCount} of {books.length} books have an uploaded edition.</p>
                </div>
                <button onClick={openNew} className="btn btn-gold btn-sm"><Plus size={13} /> New book + file</button>
              </div>
              <div className="mt-6 grid gap-3 lg:grid-cols-2">
                {books.map((book) => (
                  <div key={book.id} className="flex items-center gap-4 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
                    <img src={book.cover} alt="" className="h-20 w-14 shrink-0 rounded-[3px] object-cover" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-semibold text-white/85">{book.title}</p>
                      <p className="truncate text-[9px] text-white/30">{book.author}</p>
                      <p className="mt-2 text-[9px] text-white/30">
                        {book.hasFile ? `${book.sourceLabel || 'Uploaded'} · ${book.pageCount || '—'} pages` : 'Using Bookverse companion edition'}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col gap-2">
                      <label className="btn btn-outline btn-sm cursor-pointer justify-center">
                        <Upload size={12} /> {book.hasFile ? 'Replace' : 'Upload'}
                        <input type="file" accept=".txt,.text,.epub,.pdf" className="hidden" onChange={(event) => handleFileInput(event, book.id)} />
                      </label>
                      {book.hasFile && (
                        <button onClick={() => removeFile(book)} className="btn btn-ghost btn-sm justify-center text-rose-300/70"><Trash2 size={12} /> Remove</button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="glass flex items-start gap-3 rounded-3xl p-6">
              <Info size={16} className="mt-0.5 shrink-0 text-gold" />
              <p className="max-w-3xl text-[11px] leading-6 text-white/40">
                Upload only DRM-free books you own. Files are parsed in your browser and stored in IndexedDB — never sent anywhere. Bookverse never bundles copyrighted book text.
              </p>
            </div>
          </div>
        )}

        {/* ---------------- ORDERS ---------------- */}
        {tab === 'orders' && (
          <div className="glass rounded-3xl p-6">
            <h2 className="font-display text-lg font-semibold">Orders</h2>
            <p className="mt-1 text-[11px] text-white/35">Update status or delete records. Changes are connected to the store.</p>
            <div className="mt-6 overflow-x-auto">
              <table className="admin-table min-w-[900px]">
                <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Total</th><th>Status</th><th>Done</th></tr></thead>
                <tbody>
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td><p className="font-semibold text-white/85">{order.id}</p><p className="text-[9px] text-white/30">{new Date(order.date).toLocaleDateString('en-IN')}</p></td>
                      <td><p className="text-white/70">{order.address?.name || order.email}</p><p className="text-[9px] text-white/30">{order.email}</p></td>
                      <td><span className="text-white/55">{order.items.map((item) => item.title).slice(0, 2).join(', ')}{order.items.length > 2 ? ` +${order.items.length - 2}` : ''}</span></td>
                      <td><span className="font-semibold text-champagne">{formatPrice(order.total)}</span></td>
                      <td>
                        <div className="relative inline-block">
                          <select value={order.status} onChange={(event) => { updateOrderStatus(order.id, event.target.value); toast.success('Status updated') }} className="appearance-none rounded-full border border-white/10 bg-white/[0.04] py-1.5 pl-3 pr-8 text-[10px] text-white/75 outline-none">
                            {['Processing', 'Confirmed', 'Delivered', 'Cancelled'].map((status) => <option key={status} value={status}>{status}</option>)}
                          </select>
                          <ChevronDown size={12} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-white/30" />
                        </div>
                      </td>
                      <td>
                        <div className="flex items-center gap-2">
                          <button onClick={() => { updateOrderStatus(order.id, 'Delivered'); toast.success('Order marked done') }} className="grid h-8 w-8 place-items-center rounded-lg border border-emerald-400/20 text-emerald-300/80 hover:bg-emerald-500/10" aria-label="Mark done"><Check size={14} /></button>
                          <button onClick={() => { if (window.confirm(`Delete ${order.id}?`)) { deleteOrder(order.id); toast.success('Order deleted') } }} className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-white/50 hover:border-rose-400/30 hover:text-rose-300" aria-label="Delete order"><Trash2 size={13} /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                  {orders.length === 0 && <tr><td colSpan={6} className="py-10 text-center text-white/35">No orders yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ---------------- CATEGORIES ---------------- */}
        {tab === 'categories' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="glass rounded-3xl p-6">
              <h2 className="font-display text-lg font-semibold">Categories</h2>
              <p className="mt-1 text-[11px] text-white/35">Add or remove store shelves.</p>
              <div className="mt-6 space-y-3">
                {categories.map((category) => (
                  <div key={category.name} className="flex items-center justify-between rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3">
                    <div className="flex items-center gap-3">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: category.color || '#8b5cf6' }} />
                      <div>
                        <p className="text-[12px] font-semibold text-white/80">{category.name}</p>
                        <p className="text-[9px] text-white/30">{books.filter((book) => book.category === category.name).length} books</p>
                      </div>
                    </div>
                    <button onClick={() => { removeCategory(category.name); toast.success('Category removed') }} className="text-white/25 hover:text-rose-300" aria-label={`Remove ${category.name}`}><Trash2 size={14} /></button>
                  </div>
                ))}
              </div>
            </div>
            <div className="glass rounded-3xl p-6">
              <h2 className="font-display text-lg font-semibold">Insert category</h2>
              <form onSubmit={(event) => { event.preventDefault(); const name = new FormData(event.currentTarget).get('name')?.toString().trim(); if (!name) return; addCategory({ name, icon: 'Sparkles', color: '#c084fc', description: `Explore ${name} books.` }); event.currentTarget.reset(); toast.success('Category inserted') }} className="mt-6 flex gap-3">
                <input name="name" placeholder="e.g. Philosophy" className="field flex-1" />
                <button className="btn btn-gold"><Check size={14} /> Done</button>
              </form>
            </div>
          </div>
        )}

        {/* ---------------- USERS ---------------- */}
        {tab === 'users' && (
          <div className="glass rounded-3xl p-6">
            <h2 className="font-display text-lg font-semibold">Users</h2>
            <p className="mt-1 text-[11px] text-white/35">Manage roles and locally registered readers.</p>
            <div className="mt-6 overflow-x-auto">
              <table className="admin-table min-w-[640px]">
                <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Action</th></tr></thead>
                <tbody>
                  {[
                    { name: 'Aarav Mehta', email: 'reader@bookverse.com', role: 'reader', demo: true },
                    { name: 'Aditi Rao', email: 'admin@bookverse.com', role: 'admin', demo: true },
                    ...users,
                  ].map((entry) => (
                    <tr key={entry.email}>
                      <td><span className="font-semibold text-white/80">{entry.name}</span></td>
                      <td className="text-white/50">{entry.email}</td>
                      <td>
                        {entry.demo ? <span className="rounded-full bg-gold/10 px-2.5 py-1 text-[8px] font-bold uppercase text-gold">{entry.role}</span> : (
                          <select value={entry.role || 'reader'} onChange={(event) => { updateUserRole(entry.email, event.target.value); toast.success('Role updated') }} className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[9px] text-white/75 outline-none">
                            <option value="reader">Reader</option><option value="admin">Admin</option>
                          </select>
                        )}
                      </td>
                      <td>
                        {!entry.demo && <button onClick={() => { if (window.confirm(`Delete ${entry.name}?`)) { deleteUser(entry.email); toast.success('User deleted') } }} className="grid h-8 w-8 place-items-center rounded-lg border border-white/10 text-white/50 hover:border-rose-400/30 hover:text-rose-300"><Trash2 size={13} /></button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ---------------- SYSTEM ---------------- */}
        {tab === 'system' && (
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="glass rounded-3xl p-6">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-2xl border border-gold/15 bg-gold/[0.07] text-gold"><Database size={17} /></span>
                <div><h2 className="font-display text-lg font-semibold">Data controls</h2><p className="mt-1 text-[11px] text-white/35">All demo data lives in this browser.</p></div>
              </div>
              <div className="mt-6 space-y-3">
                <button onClick={handleExport} className="flex w-full items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-4 text-left hover:border-gold/25">
                  <span className="flex items-center gap-3"><Download size={16} className="text-gold" /><span><span className="block text-[12px] font-semibold text-white/85">Export data</span><span className="mt-0.5 block text-[10px] text-white/30">Download books, orders and settings as JSON</span></span></span><span className="text-white/20">→</span>
                </button>
                <button onClick={() => importRef.current?.click()} className="flex w-full items-center justify-between rounded-2xl border border-white/[0.07] bg-white/[0.02] px-4 py-4 text-left hover:border-gold/25">
                  <span className="flex items-center gap-3"><Upload size={16} className="text-orchid" /><span><span className="block text-[12px] font-semibold text-white/85">Import data</span><span className="mt-0.5 block text-[10px] text-white/30">Restore a previously exported JSON file</span></span></span><span className="text-white/20">→</span>
                </button>
                <input ref={importRef} type="file" accept="application/json,.json" className="hidden" onChange={handleImport} />
                <button onClick={handleReset} className="flex w-full items-center justify-between rounded-2xl border border-rose-400/15 bg-rose-500/[0.04] px-4 py-4 text-left hover:border-rose-400/40">
                  <span className="flex items-center gap-3"><RotateCcw size={16} className="text-rose-300" /><span><span className="block text-[12px] font-semibold text-white/85">Reset everything</span><span className="mt-0.5 block text-[10px] text-white/30">Restore catalog, users, orders and remove files</span></span></span><span className="text-rose-300/60">→</span>
                </button>
              </div>
            </div>
            <div className="glass rounded-3xl p-6">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-2xl border border-emerald-400/15 bg-emerald-400/[0.07] text-emerald-300"><ShieldCheck size={17} /></span>
                <div><h2 className="font-display text-lg font-semibold">Connected store</h2><p className="mt-1 text-[11px] text-white/35">Every action here updates the live store.</p></div>
              </div>
              <div className="mt-6 space-y-4 text-[11px] leading-6 text-white/45">
                <p><span className="font-semibold text-white/75">Main store</span> — <code className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-gold">{STORE_URL}</code></p>
                <p><span className="font-semibold text-white/75">Sync server</span> — <code className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-gold">http://127.0.0.1:8787</code></p>
                <p><span className="font-semibold text-white/75">Shared state</span> — <code className="rounded bg-white/[0.05] px-1.5 py-0.5 text-[10px] text-gold">book-hub/data/state.json</code></p>
                <p><span className="font-semibold text-white/75">Done</span> — confirms every save, price change and order update. The main store updates instantly.</p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Book editor — Insert / Update with Done */}
      <AnimatePresence>
        {editing && (
          <motion.div
            className="fixed inset-0 z-[140] flex items-start justify-center overflow-y-auto bg-[#03040a]/80 px-4 py-10 backdrop-blur-md"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={closeEditor}
          >
            <motion.form
              initial={{ opacity: 0, y: 22, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 10 }}
              onClick={(event) => event.stopPropagation()}
              onSubmit={saveBook}
              className="glass-strong w-full max-w-5xl rounded-3xl p-6 md:p-8"
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="eyebrow">{editing === 'new' ? 'Insert book' : 'Update book'}</p>
                  <h2 className="mt-3 font-display text-2xl font-semibold">{editing === 'new' ? 'Add a new title' : `Edit “${form.title}”`}</h2>
                </div>
                <button type="button" onClick={closeEditor} className="icon-btn h-9 w-9"><X size={16} /></button>
              </div>

              <div className="mt-7 grid gap-6 lg:grid-cols-[300px_1fr]">
                <div>
                  <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
                    {form.cover ? <img src={form.cover} alt="Cover preview" className="aspect-[2/3] w-full object-cover" /> : <div className="flex aspect-[2/3] items-center justify-center text-white/20"><ImagePlus size={28} /></div>}
                  </div>
                  <label className="btn btn-outline btn-sm mt-4 w-full cursor-pointer"><ImagePlus size={14} /> Upload cover<input type="file" accept="image/*" className="hidden" onChange={handleCover} /></label>

                  <div className="mt-5 rounded-2xl border border-white/[0.08] bg-white/[0.02] p-4">
                    <div className="flex items-center gap-2"><FileUp size={14} className="text-gold" /><p className="text-[11px] font-semibold text-white/80">Reading file</p></div>
                    <p className="mt-2 text-[9px] leading-5 text-white/30">Attach a DRM-free TXT, EPUB or PDF you own.</p>
                    <label className="btn btn-gold btn-sm mt-3 w-full cursor-pointer justify-center">
                      {uploading ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />}
                      {form.hasFile ? 'Replace file' : 'Upload book file'}
                      <input type="file" accept=".txt,.text,.epub,.pdf" className="hidden" onChange={(event) => handleFileInput(event)} disabled={uploading} />
                    </label>
                    <button type="button" onClick={() => setPasteMode((value) => !value)} className="btn btn-ghost btn-sm mt-2 w-full justify-center text-white/50"><FileText size={13} /> {pasteMode ? 'Cancel pasting' : 'Paste text instead'}</button>
                    {form.hasFile && (
                      <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-emerald-500/[0.07] p-2.5">
                        <span className="min-w-0 truncate text-[9px] text-emerald-300/80">{form.fileName || 'Attached edition'}</span>
                        <button type="button" onClick={() => { detachBookFile(editing); setField('hasFile', false); toast.success('File detached') }} className="text-rose-300/70"><X size={12} /></button>
                      </div>
                    )}
                    <AnimatePresence>
                      {uploadStatus && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-3 flex items-center gap-2 text-[9px] text-gold/80">{uploading && <Loader2 size={11} className="animate-spin" />} {uploadStatus}</motion.p>}
                    </AnimatePresence>
                    {pasteMode && (
                      <div className="mt-3 space-y-2">
                        <textarea value={pasteText} onChange={(event) => setPasteText(event.target.value)} rows={6} placeholder="Paste book text. Lines like “Chapter 1” become chapters." className="field resize-none text-[10px]" />
                        <button type="button" onClick={handlePaste} disabled={uploading} className="btn btn-gold btn-sm w-full justify-center">Save text edition</button>
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Title" value={form.title} onChange={(value) => setField('title', value)} />
                  <Field label="Author" value={form.author} onChange={(value) => setField('author', value)} />
                  <label className="block"><span className="label">Category</span><select value={form.category} onChange={(event) => setField('category', event.target.value)} className="field">{categories.map((category) => <option key={category.name} value={category.name}>{category.name}</option>)}</select></label>
                  <Field label="Tag" value={form.tag} onChange={(value) => setField('tag', value)} />
                  <Field label="Price (₹)" type="number" value={form.price} onChange={(value) => setField('price', value)} />
                  <Field label="MRP (₹)" type="number" value={form.mrp} onChange={(value) => setField('mrp', value)} />
                  <Field label="Rating" type="number" step="0.1" value={form.rating} onChange={(value) => setField('rating', value)} />
                  <Field label="Pages" type="number" value={form.pages} onChange={(value) => setField('pages', value)} />
                  <Field label="Published" type="number" value={form.published} onChange={(value) => setField('published', value)} />
                  <Field label="Stock" type="number" value={form.stock} onChange={(value) => setField('stock', value)} />
                  <div className="sm:col-span-2"><Field label="Cover URL / path" value={typeof form.cover === 'string' && form.cover.startsWith('data:') ? '(uploaded image)' : form.cover} onChange={(value) => setField('cover', value)} placeholder="/covers/cover.jpg or https://..." /></div>
                  <div className="sm:col-span-2"><label className="block"><span className="label">Description</span><textarea value={form.description} onChange={(event) => setField('description', event.target.value)} rows={4} className="field resize-none" /></label></div>
                  <div className="sm:col-span-2"><Field label="Hook line" value={form.hook} onChange={(value) => setField('hook', value)} /></div>
                  <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1">
                    {[['featured', 'Featured'], ['trending', 'Trending'], ['bestseller', 'Bestseller'], ['newArrival', 'New arrival']].map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2 text-[11px] text-white/60">
                        <input type="checkbox" checked={!!form[key]} onChange={(event) => setField(key, event.target.checked)} className="accent-[#e8b86d]" /> {label}
                      </label>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-8 flex items-center justify-end gap-3 border-t border-white/[0.07] pt-5">
                <button type="button" onClick={closeEditor} className="btn btn-ghost">Cancel</button>
                <button type="submit" className="btn btn-gold"><Check size={14} /> Done — {editing === 'new' ? 'Insert book' : 'Save update'}</button>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function PriceRow({ book, onDone }) {
  const [price, setPrice] = useState(String(book.price))
  const [mrp, setMrp] = useState(String(book.mrp))
  return (
    <tr>
      <td>
        <div className="flex items-center gap-3">
          <img src={book.cover} alt="" className="h-10 w-7 rounded-[2px] object-cover" />
          <div className="max-w-[200px]"><p className="truncate font-semibold text-white/85">{book.title}</p><p className="truncate text-[9px] text-white/30">{book.author}</p></div>
        </div>
      </td>
      <td><span className="text-white/55">{book.category}</span></td>
      <td><input value={price} onChange={(event) => setPrice(event.target.value)} type="number" className="field w-24 py-1.5 text-[11px]" /></td>
      <td><input value={mrp} onChange={(event) => setMrp(event.target.value)} type="number" className="field w-24 py-1.5 text-[11px]" /></td>
      <td><span className="text-[10px] text-emerald-300/80">{book.mrp > book.price ? `${Math.round((1 - book.price / book.mrp) * 100)}% off` : '—'}</span></td>
      <td><button onClick={() => onDone(book, price, mrp)} className="btn btn-outline btn-sm"><Check size={12} /> Done</button></td>
    </tr>
  )
}

function Field({ label, value, onChange, type = 'text', step, placeholder }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      <input type={type} step={step} value={value ?? ''} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="field" />
    </label>
  )
}

function Stat({ icon: Icon, label, value, color }) {
  return (
    <div className="glass rounded-2xl p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-white/30">{label}</p>
          <p className="mt-3 font-display text-2xl font-semibold text-white">{value}</p>
        </div>
        <span className="grid h-10 w-10 place-items-center rounded-xl" style={{ background: `${color}18`, color }}><Icon size={18} /></span>
      </div>
    </div>
  )
}

function Hint({ icon: Icon, title, text, color }) {
  return (
    <div className="glass rounded-2xl p-5">
      <span className="grid h-9 w-9 place-items-center rounded-xl" style={{ background: `${color}18`, color }}><Icon size={16} /></span>
      <p className="mt-4 font-display text-[15px] font-semibold text-white">{title}</p>
      <p className="mt-1.5 text-[10px] leading-5 text-white/40">{text}</p>
    </div>
  )
}
