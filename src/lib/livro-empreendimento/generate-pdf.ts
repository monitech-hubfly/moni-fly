import type { Browser } from 'puppeteer'
import { montarPptxEditavel } from '@/lib/livro-empreendimento/pptx-editavel'

/**
 * Converte o HTML do book em PDF e em PowerPoint.
 * O PDF sai da página no Chrome. O PowerPoint usa texto, tabela e
 * imagem separados, para cada campo continuar editável.
 *
 * No Vercel o Chrome completo do pacote `puppeteer` não entra na função.
 * Lá usamos `@sparticuz/chromium` (Chrome 143) com `puppeteer-core`.
 * Localmente continua o Puppeteer com o Chrome instalado na máquina.
 */
const ARGS_LOCAL = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu', '--disable-dev-shm-usage']
const LARGURA_PX = 1334
const ALTURA_PX = 750

async function launchBrowser(): Promise<Browser> {
  if (process.env.VERCEL) {
    const chromium = (await import('@sparticuz/chromium')).default
    const puppeteer = (await import('puppeteer-core')).default
    chromium.setGraphicsMode = false
    const browser = await puppeteer.launch({
      args: chromium.args,
      executablePath: await chromium.executablePath(),
      headless: true,
    })
    return browser as unknown as Browser
  }

  const puppeteer = (await import('puppeteer')).default
  return puppeteer.launch({
    headless: true,
    args: ARGS_LOCAL,
  })
}

export async function generateBook(html: string, formato: 'pdf' | 'pptx'): Promise<Buffer> {
  const browser = await launchBrowser()

  try {
    const page = await browser.newPage()
    await page.setViewport({
      width: LARGURA_PX,
      height: ALTURA_PX,
      deviceScaleFactor: formato === 'pdf' ? 2 : 1,
    })
    await page.setContent(html, {
      waitUntil: 'load',
      timeout: 60000,
    })
    await Promise.race([
      page.evaluate(async () => {
        await document.fonts.ready
        await Promise.all(Array.from(document.images).map((img) => {
          if (img.complete) return
          return new Promise<void>((resolve) => {
            img.addEventListener('load', () => resolve(), { once: true })
            img.addEventListener('error', () => resolve(), { once: true })
          })
        }))
      }),
      new Promise((resolve) => setTimeout(resolve, 8000)),
    ])

    if (formato === 'pdf') {
      return Buffer.from(await page.pdf({
        width: `${LARGURA_PX}px`,
        height: `${ALTURA_PX}px`,
        printBackground: true,
        margin: { top: '0', right: '0', bottom: '0', left: '0' },
      }))
    }

    return await montarPptxEditavel(page)
  } finally {
    await browser.close().catch(() => undefined)
  }
}
