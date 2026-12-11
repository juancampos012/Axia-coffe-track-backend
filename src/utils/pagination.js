// Paginación en servidor con el mismo formato que usa GET /expenses:
//   ?page=N&limit=M  ->  { data, total, page, totalPages }
// Si la petición no trae `page`, parsePagination devuelve null y el endpoint
// responde la lista completa como antes (retrocompatible).

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 100;

const parsePagination = (query = {}) => {
  if (query.page === undefined) return null;
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(query.limit, 10) || DEFAULT_LIMIT));
  return { page, limit, skip: (page - 1) * limit };
};

const paginatedResponse = (data, total, { page, limit }) => ({
  data,
  total,
  page,
  totalPages: Math.ceil(total / limit) || 1,
});

// Dirección de orden segura: solo 'asc' o 'desc'
const parseDirection = (value, fallback = 'asc') => (value === 'asc' || value === 'desc' ? value : fallback);

module.exports = { parsePagination, paginatedResponse, parseDirection };
