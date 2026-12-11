// Validación y serialización del modelo Client.
// Los mensajes se devuelven tal cual al frontend (se muestran en un alert).

const NAME_REGEX = /^[A-Za-zÁÉÍÓÚÜÑáéíóúüñ\s]{3,40}$/;
const PHONE_REGEX = /^\d{10}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_DECIMAL_10_2 = 99999999.99;
const MAX_INT = 2147483647;

class ValidationError extends Error {}

const fail = (message) => { throw new ValidationError(message); };

const isBlank = (value) => value === null || value === undefined || (typeof value === 'string' && value.trim() === '');

const today = () => new Date().toISOString().slice(0, 10);

// Texto opcional: undefined = no tocar, '' / null = limpiar
const parseOptionalText = (value, label, maxLength) => {
  if (value === undefined) return undefined;
  if (isBlank(value)) return null;
  if (typeof value !== 'string') fail(`${label} no es válido.`);
  const text = value.trim();
  if (maxLength && text.length > maxLength) fail(`${label} no puede superar ${maxLength} caracteres.`);
  return text;
};

const parseRequiredText = (value, label, maxLength) => {
  if (isBlank(value)) fail(`${label} es obligatorio.`);
  return parseOptionalText(value, label, maxLength);
};

const parseName = (value, label) => {
  const name = parseRequiredText(value, label);
  if (!NAME_REGEX.test(name)) fail(`${label} debe tener entre 3 y 40 letras.`);
  return name;
};

const parseBirthDate = (value) => {
  if (isBlank(value)) fail('La fecha de nacimiento es obligatoria.');
  // Acepta "YYYY-MM-DD" o un ISO completo; solo se usan los 10 primeros caracteres
  const text = String(value).trim().slice(0, 10);
  const match = DATE_REGEX.exec(text);
  if (!match) fail('La fecha de nacimiento no es válida (formato AAAA-MM-DD).');
  const date = new Date(`${text}T00:00:00.000Z`);
  // Descarta fechas como 2023-02-30 que Date "corrige" al mes siguiente
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    fail('La fecha de nacimiento no es válida.');
  }
  if (text > today()) fail('La fecha de nacimiento no puede ser futura.');
  if (Number(match[1]) < 1900) fail('La fecha de nacimiento no es válida.');
  return date;
};

const parsePositiveDecimal = (value, label) => {
  if (isBlank(value)) fail(`${label} es obligatorio.`);
  const number = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  if (!Number.isFinite(number)) fail(`${label} debe ser un número.`);
  const rounded = Math.round(number * 100) / 100;
  if (rounded <= 0) fail(`${label} debe ser mayor que 0.`);
  if (rounded > MAX_DECIMAL_10_2) fail(`${label} es demasiado grande.`);
  return rounded;
};

const parsePositiveInt = (value, label) => {
  if (isBlank(value)) fail(`${label} es obligatorio.`);
  const number = typeof value === 'number' ? value : Number(value);
  if (!Number.isInteger(number)) fail(`${label} debe ser un número entero.`);
  if (number <= 0) fail(`${label} debe ser mayor que 0.`);
  if (number > MAX_INT) fail(`${label} es demasiado grande.`);
  return number;
};

const parsePhone = (value) => {
  const phone = parseOptionalText(value, 'El teléfono');
  if (phone && !PHONE_REGEX.test(phone)) fail('El teléfono debe tener 10 dígitos.');
  return phone;
};

const parseEmail = (value) => {
  const email = parseOptionalText(value, 'El correo');
  if (email && !EMAIL_REGEX.test(email)) fail('El correo no es válido.');
  return email;
};

const checkCoffeeHectares = (coffee, total) => {
  if (coffee !== null && coffee !== undefined && total !== null && total !== undefined && Number(coffee) > Number(total)) {
    fail('Las hectáreas en café no pueden ser mayores que las hectáreas totales de la finca.');
  }
};

// Una finca: todos los campos obligatorios
const parseFarm = (farm, index) => {
  if (!farm || typeof farm !== 'object') fail(`La finca ${index + 1} no es válida.`);
  const prefix = (label) => `${label} (finca ${index + 1})`;
  const data = {
    name: parseRequiredText(farm.name, prefix('El nombre de la finca'), 80),
    vereda: parseRequiredText(farm.vereda, prefix('La vereda de la finca'), 80),
    totalHectares: parsePositiveDecimal(farm.totalHectares, prefix('Las hectáreas totales')),
    coffeeHectares: parsePositiveDecimal(farm.coffeeHectares, prefix('Las hectáreas en café')),
    coffeeTrees: parsePositiveInt(farm.coffeeTrees, prefix('El número de árboles de café')),
  };
  checkCoffeeHectares(data.coffeeHectares, data.totalHectares);
  return data;
};

// Acepta `farms: [...]` o, por compatibilidad, los campos planos antiguos (farmName, farmVereda...)
const LEGACY_FARM_KEYS = ['farmName', 'farmVereda', 'farmTotalHectares', 'farmCoffeeHectares', 'coffeeTrees'];

const readFarms = (body) => {
  if (body.farms !== undefined) return body.farms;
  if (LEGACY_FARM_KEYS.some((key) => body[key] !== undefined)) {
    return [{
      name: body.farmName,
      vereda: body.farmVereda,
      totalHectares: body.farmTotalHectares,
      coffeeHectares: body.farmCoffeeHectares,
      coffeeTrees: body.coffeeTrees,
    }];
  }
  return undefined;
};

// Las fincas son opcionales: un cliente puede no tener ninguna ([]).
const parseFarms = (farms) => {
  if (!Array.isArray(farms)) fail('Las fincas deben enviarse como una lista.');
  if (farms.length > 50) fail('Un cliente no puede tener más de 50 fincas.');
  return farms.map(parseFarm);
};

// POST /clients: fecha de nacimiento obligatoria; fincas y correo no.
// Devuelve { data, farms } para crear el cliente y sus fincas.
const validateCreateClient = (body = {}) => {
  const data = {
    identification: parseRequiredText(body.identification, 'La identificación'),
    firstName: parseName(body.firstName, 'El primer nombre'),
    middleName: parseOptionalText(body.middleName, 'El segundo nombre', 40),
    lastName: parseName(body.lastName, 'El primer apellido'),
    secondLastName: parseOptionalText(body.secondLastName, 'El segundo apellido', 40),
    phone: parsePhone(body.phone),
    email: parseEmail(body.email),
    birthDate: parseBirthDate(body.birthDate),
  };
  const rawFarms = readFarms(body);
  return { data, farms: rawFarms === undefined || rawFarms === null ? [] : parseFarms(rawFarms) };
};

// PATCH /clients/:id: solo se validan y actualizan los campos presentes en el body.
// Los ausentes quedan undefined y Prisma no los toca (no se sobrescriben con null).
// `farms` presente => reemplaza todas las fincas del cliente ([] las elimina); ausente => no se tocan.
const validateUpdateClient = (body = {}) => {
  const has = (key) => body[key] !== undefined;
  const data = {
    identification: has('identification') ? parseRequiredText(body.identification, 'La identificación') : undefined,
    firstName: has('firstName') ? parseName(body.firstName, 'El primer nombre') : undefined,
    middleName: parseOptionalText(body.middleName, 'El segundo nombre', 40),
    lastName: has('lastName') ? parseName(body.lastName, 'El primer apellido') : undefined,
    secondLastName: parseOptionalText(body.secondLastName, 'El segundo apellido', 40),
    phone: parsePhone(body.phone),
    email: parseEmail(body.email),
    birthDate: has('birthDate') ? parseBirthDate(body.birthDate) : undefined,
  };
  const rawFarms = readFarms(body);
  return { data, farms: rawFarms === undefined ? undefined : parseFarms(rawFarms) };
};

// Prisma devuelve DECIMAL como Decimal (se serializa como string) y DATE como Date con hora.
// Se normalizan para que el JSON lleve number y "YYYY-MM-DD".
const toNumberOrNull = (value) => (value === null || value === undefined ? null : Number(value));

const serializeFarm = (farm) => ({
  ...farm,
  totalHectares: toNumberOrNull(farm.totalHectares),
  coffeeHectares: toNumberOrNull(farm.coffeeHectares),
});

const serializeClient = (client) => {
  if (!client) return client;
  const result = { ...client };
  if ('birthDate' in client) result.birthDate = client.birthDate ? client.birthDate.toISOString().slice(0, 10) : null;
  if (Array.isArray(client.farms)) result.farms = client.farms.map(serializeFarm);
  return result;
};

module.exports = { ValidationError, validateCreateClient, validateUpdateClient, serializeClient };
