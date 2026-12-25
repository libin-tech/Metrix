import { parentPort, workerData } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

// PDF parsing is isolated from the request loop and terminated by the parent on timeout.
const cMapUrl = fileURLToPath(new URL('./cmaps/', import.meta.resolve('pdfjs-dist/package.json')))
const task = getDocument({
  cMapUrl,
  cMapPacked: true,
  data: workerData,
  verbosity: 0,
  disableFontFace: true,
  stopAtErrors: false,
})
try {
  const document = await task.promise
  const pages: string[] = []
  for (let n = 1; n <= Math.min(document.numPages, 500); n++) {
    const page = await document.getPage(n)
    const { items } = await page.getTextContent()
    pages.push(
      items
        .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
        .join('')
        .replace(/[ \t]+/g, ' ')
        .slice(0, 18000),
    )
    page.cleanup()
  }
  parentPort!.postMessage(pages)
} finally {
  await task.destroy()
}
