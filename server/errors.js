export class AppError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const bad = (message, extra) => new AppError(400, 'bad_request', message, extra);
export const notFound = (message = 'Bulunamadı.') => new AppError(404, 'not_found', message);
