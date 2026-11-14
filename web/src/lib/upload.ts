import { DOCUMENTS_BUCKET, supabase } from './supabase'
import type { DocType } from './types'

/** Bucket rules (enforced by Supabase Storage as well). */
export const MAX_BYTES = 2 * 1024 * 1024
export const ACCEPTED_MIME = ['image/jpeg', 'image/png', 'application/pdf']
export const ACCEPT_ATTR = 'image/jpeg,image/png,application/pdf'

/** A failure with a plain message that already says what to do next. */
export class UploadError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'UploadError'
  }
}

/** One random folder per request keeps the paths unguessable. */
export const newUploadFolder = () => crypto.randomUUID()

const MAX_SIDE = 1600

async function compressImage(file: File): Promise<File> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new UploadError('Não conseguimos abrir esta foto. Tire outra foto do documento e envie de novo.')
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close?.()
  for (const quality of [0.82, 0.7, 0.55, 0.4]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (blob && blob.size <= MAX_BYTES) {
      const name = file.name.replace(/\.[^.]+$/, '') + '.jpg'
      return new File([blob], name, { type: 'image/jpeg' })
    }
  }
  throw new UploadError('A foto ficou grande demais. Tire a foto mais de perto, só do documento, e envie de novo.')
}

/**
 * Checks the file and makes it fit the 2 MB limit.
 * Phone photos are usually 3 to 8 MB, so images are shrunk here, without the person noticing.
 */
export async function prepareFile(file: File): Promise<File> {
  const type = file.type || ''
  if (type === 'application/pdf') {
    if (file.size > MAX_BYTES) {
      throw new UploadError('Este PDF tem mais de 2 MB. Envie um PDF menor ou tire uma foto do documento.')
    }
    return file
  }
  if (type.startsWith('image/')) {
    const small = file.size <= 900 * 1024 && ACCEPTED_MIME.includes(type)
    return small ? file : compressImage(file)
  }
  throw new UploadError('Este tipo de arquivo não é aceito. Envie uma foto (JPG ou PNG) ou um PDF.')
}

/** Uploads one document and returns its storage path, to be passed to the server. */
export async function uploadDocument(folder: string, type: DocType, file: File): Promise<string> {
  const ready = await prepareFile(file)
  const ext = ready.type === 'application/pdf' ? 'pdf' : ready.type === 'image/png' ? 'png' : 'jpg'
  const path = `${folder}/${type}-${Date.now()}.${ext}`
  const { error } = await supabase.storage
    .from(DOCUMENTS_BUCKET)
    .upload(path, ready, { contentType: ready.type, upsert: false, cacheControl: '3600' })
  if (error) {
    console.error('[upload]', error)
    throw new UploadError('Não foi possível enviar o arquivo. Confira sua internet e tente de novo.')
  }
  return path
}
