/** Eroare care ajunge la client ca răspuns HTTP: status, cod scurt și mesaj pentru om. */
export class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
