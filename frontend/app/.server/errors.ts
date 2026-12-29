export class AppError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function badRequest(message: string, details?: unknown): AppError {
  return new AppError(400, message, details);
}

export function notFound(message: string): AppError {
  return new AppError(404, message);
}

export function toErrorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return Response.json(
      { error: error.message, details: error.details ?? null },
      { status: error.status },
    );
  }
  console.error("[StoreOS] Unhandled server error", error);
  return Response.json(
    { error: "An unexpected server error occurred." },
    { status: 500 },
  );
}

export function toRouteError(error: unknown): {
  status: number;
  message: string;
  details?: unknown;
} {
  if (error instanceof AppError) {
    return {
      status: error.status,
      message: error.message,
      details: error.details,
    };
  }
  console.error("[StoreOS] Unhandled route error", error);
  return {
    status: 500,
    message: "An unexpected server error occurred. Check the server logs.",
  };
}
