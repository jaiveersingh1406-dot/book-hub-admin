// Book-file library for Bookverse.
// Uploaded, DRM-free files (TXT / EPUB / PDF) are parsed into reader pages,
// cached in IndexedDB, and mirrored to the shared sync server so the separate
// admin website and the main store website read the same editions.

import { deleteSharedFile, fetchSharedFile, listSharedFiles, saveSharedFile } from './sync'

const DB_NAME = 'bookverse-library'
const DB_VERSION = 1
const STORE = 'books'

function openDB() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) {
      reject(new Error('IndexedDB is not available in this browser'))
      return
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'bookId' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function tx(mode, run) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE, mode)
    const store = transaction.objectStore(STORE)
    let result
    try {
      result = run(store)
    } catch (error) {
      reject(error)
      return
    }
    transaction.oncomplete = () => resolve(result?.result ?? result)
    transaction.onerror = () => reject(transaction.error)
    transaction.onabort = () => reject(transaction.error)
  })
}

function saveLocal(record) {
  return tx('readwrite', (store) => store.put(record))
}

export async function saveBookFile(record) {
  await saveLocal(record).catch(() => {})
  await saveSharedFile(record.bookId, record)
  return record
}

export async function getBookFile(bookId) {
  const local = await tx('readonly', (store) => store.get(bookId))
  if (local) return local
  const remote = await fetchSharedFile(bookId)
  if (remote) {
    await saveLocal(remote).catch(() => {})
    return remote
  }
  return local
}

export async function deleteBookFile(bookId) {
  await tx('readwrite', (store) => store.delete(bookId)).catch(() => {})
  await deleteSharedFile(bookId)
}

export async function listBookFiles() {
  const local = await tx('readonly', (store) => store.getAll()).catch(() => [])
  const records = Array.isArray(local) ? [...local] : []
  const known = new Set(records.map((record) => record.bookId))
  const remoteList = await listSharedFiles()
  for (const item of remoteList) {
    if (!item.bookId || known.has(item.bookId)) continue
    const record = await fetchSharedFile(item.bookId)
    if (record) {
      records.push(record)
      known.add(item.bookId)
    }
  }
  return records
}

/* ------------------------------------------------------------------ */
/* Text -> reader pages                                                 */
/* ------------------------------------------------------------------ */

const WORDS_PER_PAGE = 420

function wordsToParagraphs(words, size = WORDS_PER_PAGE) {
  const chunks = []
  for (let i = 0; i < words.length; i += size) {
    chunks.push(words.slice(i, i + size).join(' '))
  }
  return chunks
}

function cleanText(value) {
  return value
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function formatChapterTitle(raw, index) {
  const clean = cleanText(raw).replace(/[:\-–—\s]+$/, '')
  if (!clean) return `Chapter ${index + 1}`
  return clean.length > 60 ? `${clean.slice(0, 57)}…` : clean
}

function makePages({ title, author, chapters }) {
  const pages = [
    {
      id: 'uploaded-title',
      page: 1,
      chapter: 'Title Page',
      isTitle: true,
      paragraphs: [title || 'Untitled', author ? `by ${author}` : 'Bookverse edition', 'Your uploaded edition · Bookverse reader'],
    },
  ]
  chapters.forEach((chapter, chapterIndex) => {
    const words = cleanText(chapter.text).split(/\s+/).filter(Boolean)
    const chunks = wordsToParagraphs(words)
    if (!chunks.length) return
    chunks.forEach((chunk, pageIndex) => {
      pages.push({
        id: `uploaded-${chapterIndex}-${pageIndex}`,
        page: pages.length + 1,
        chapter: chapter.title,
        chapterNumber: chapterIndex + 1,
        paragraphs: pageIndex === 0 ? [chunk] : [`${chunk}`],
      })
    })
  })
  return pages.map((page, index) => ({ ...page, page: index + 1 }))
}

function splitTextIntoChapters(text) {
  const normalized = text.replace(/\r\n/g, '\n')
  const lines = normalized.split('\n')
  const pattern = /^\s*(chapter|part|book|section|act)\s+([0-9ivxlcdm]+|[a-z]+)\b[\s:.\-—]*(.*)$/i
  const chapters = []
  let current = null
  let foundAny = false

  lines.forEach((line) => {
    const match = line.match(pattern)
    if (match) {
      if (current) chapters.push(current)
      foundAny = true
      const name = `${match[1]} ${match[2]}${match[3] ? `: ${match[3].trim()}` : ''}`
      current = { title: formatChapterTitle(name, chapters.length), text: '' }
    } else if (current) {
      current.text += `${line}\n`
    }
  })
  if (current) chapters.push(current)

  if (!foundAny || chapters.length < 2) {
    // No chapter markers — split the whole text into readable "chapters".
    const words = normalized.split(/\s+/).filter(Boolean)
    const perChapter = WORDS_PER_PAGE * 6
    const fallback = []
    for (let i = 0; i < words.length; i += perChapter) {
      fallback.push({
        title: `Part ${fallback.length + 1}`,
        text: words.slice(i, i + perChapter).join(' '),
      })
    }
    return fallback
  }
  return chapters
}

function textFromHtml(html) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  doc.querySelectorAll('script, style, nav, header, footer').forEach((node) => node.remove())
  const blocks = Array.from(doc.querySelectorAll('p, h1, h2, h3, h4, li, blockquote'))
    .map((node) => node.textContent.trim())
    .filter(Boolean)
  if (blocks.length) return blocks.join('\n\n')
  return (doc.body?.textContent || '').replace(/\s+/g, ' ').trim()
}

function joinPath(dir, file) {
  if (!file) return ''
  if (file.startsWith('/')) return file.slice(1)
  if (!dir) return file
  return `${dir.replace(/\/$/, '')}/${file}`
}

async function parseTxt(file) {
  const text = await file.text()
  const chapters = splitTextIntoChapters(text)
  return { chapters, label: 'Text edition' }
}

async function parseEpub(file) {
  const JSZip = (await import('jszip')).default
  const zip = await JSZip.loadAsync(file)
  const containerFile = zip.file('META-INF/container.xml')
  if (!containerFile) throw new Error('This EPUB has no container.xml')

  const container = await containerFile.async('text')
  const containerDoc = new DOMParser().parseFromString(container, 'application/xml')
  const opfPath = containerDoc.querySelector('rootfile')?.getAttribute('full-path')
  if (!opfPath) throw new Error('Could not locate the EPUB package file')

  const opf = await zip.file(opfPath)?.async('text')
  if (!opf) throw new Error('Could not read the EPUB package file')
  const opfDoc = new DOMParser().parseFromString(opf, 'application/xml')
  const dir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/')) : ''

  const manifest = {}
  opfDoc.querySelectorAll('manifest > item').forEach((item) => {
    manifest[item.getAttribute('id')] = {
      href: item.getAttribute('href'),
      type: item.getAttribute('media-type'),
    }
  })

  const spine = Array.from(opfDoc.querySelectorAll('spine > itemref'))
    .map((ref) => manifest[ref.getAttribute('idref')])
    .filter((item) => item && item.href && !/css|javascript|image|font/i.test(item.type))

  const chapters = []
  for (const item of spine) {
    const entry = zip.file(joinPath(dir, item.href))
    if (!entry) continue
    const html = await entry.async('text')
    const text = textFromHtml(html)
    if (text.length < 30) continue
    chapters.push({ title: formatChapterTitle(text.split('\n')[0], chapters.length), text })
  }
  if (!chapters.length) throw new Error('No readable chapters were found in this EPUB')
  return { chapters, label: 'EPUB edition' }
}

async function parsePdf(file) {
  const pdfjs = await import('pdfjs-dist')
  const workerUrl = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const buffer = await file.arrayBuffer()
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise
  const chapters = []
  const max = Math.min(doc.numPages, 1200)
  for (let pageNo = 1; pageNo <= max; pageNo += 1) {
    const page = await doc.getPage(pageNo)
    const content = await page.getTextContent()
    const text = content.items.map((item) => item.str).join(' ').replace(/\s+/g, ' ').trim()
    if (text.length > 20) {
      chapters.push({ title: `Page ${pageNo}`, text })
    }
  }
  if (!chapters.length) throw new Error('No selectable text found in this PDF (it may be scanned images)')
  return { chapters, label: 'PDF edition' }
}

export async function parseBookFile(file, onProgress) {
  if (!file) throw new Error('Choose a file first')
  const name = file.name || 'Untitled'
  const ext = name.split('.').pop()?.toLowerCase()
  const type = ['txt', 'text', 'epub', 'pdf'].includes(ext) ? ext : 'txt'
  onProgress?.('Reading file…')
  let result
  if (type === 'epub') result = await parseEpub(file)
  else if (type === 'pdf') result = await parsePdf(file)
  else result = await parseTxt(file)
  onProgress?.('Building pages…')
  const pages = makePages({ title: name.replace(/\.[^.]+$/, ''), author: '', chapters: result.chapters })
  return {
    pages,
    meta: {
      fileName: name,
      fileType: type,
      fileSize: file.size,
      pageCount: pages.length,
      sourceLabel: result.label,
      uploadedAt: new Date().toISOString(),
    },
    file,
  }
}

export async function parsePastedText({ title, author, text }) {
  if (!text?.trim()) throw new Error('Paste some book text first')
  const chapters = splitTextIntoChapters(text)
  const pages = makePages({ title: title || 'Untitled', author: author || '', chapters })
  return {
    pages,
    meta: {
      fileName: `${(title || 'untitled').replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.txt`,
      fileType: 'text',
      fileSize: new Blob([text]).size,
      pageCount: pages.length,
      sourceLabel: 'Pasted text edition',
      uploadedAt: new Date().toISOString(),
    },
    file: null,
  }
}
