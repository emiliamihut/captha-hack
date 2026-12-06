class HttpError(Exception):
    """Eroare care ajunge la client ca raspuns HTTP: status, cod scurt si mesaj pentru om."""

    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
