export interface ApiOk<T> {
  ok: true
  data: T
}

export interface ApiErrorBody {
  ok: false
  error: {
    message: string
    command?: string
    stdout?: string
    stderr?: string
    exitCode?: number
  }
}

export function ok<T>(data: T): ApiOk<T> {
  return { ok: true, data }
}

export function fail(message: string, extra: Omit<ApiErrorBody['error'], 'message'> = {}): ApiErrorBody {
  return { ok: false, error: { message, ...extra } }
}
