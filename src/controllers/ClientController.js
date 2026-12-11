const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const logger = require('../config/logger');
const { ValidationError, validateCreateClient, validateUpdateClient, serializeClient } = require('../utils/clientValidation');
const { parsePagination, paginatedResponse, parseDirection } = require('../utils/pagination');

const CLIENT_FIELDS = {
  id: true,
  tenantId: true,
  identification: true,
  firstName: true,
  middleName: true,
  lastName: true,
  secondLastName: true,
  phone: true,
  email: true,
  birthDate: true,
  createdAt: true,
};

const FARM_FIELDS = {
  id: true,
  name: true,
  vereda: true,
  totalHectares: true,
  coffeeHectares: true,
  coffeeTrees: true,
};

// Fincas en orden de creación para que el listado sea estable
const FARMS_INCLUDE = { farms: { select: FARM_FIELDS, orderBy: [{ createdAt: 'asc' }, { name: 'asc' }] } };

// Errores de validación o de unicidad: { message } legible para el alert del frontend
const handleClientWriteError = (error, res) => {
  if (error instanceof ValidationError) return res.status(400).json({ message: error.message });
  if (error.code === 'P2002') {
    return res.status(409).json({ message: 'Ya existe un cliente con esa identificación.' });
  }
  return null;
};

const createClient = async (req, res) => {
  try {
    const { tenantId } = req.body;
    const { data, farms } = validateCreateClient(req.body);
    const clientCompany = await prisma.company.findUnique({ where: { id: tenantId } });

    if (!clientCompany) return res.status(404).json({ error: 'Empresa no encontrada', message: 'Empresa no encontrada' });

    const newClient = await prisma.client.create({
      data: {
        ...data,
        tenant: { connect: { id: tenantId } },
        farms: { create: farms.map((farm) => ({ ...farm, tenantId })) },
      },
      include: FARMS_INCLUDE,
    });
    return res.status(201).json(serializeClient(newClient));
  } catch (error) {
    if (handleClientWriteError(error, res)) return;
    logger.error('Error al crear Cliente:', error);
    return res.status(500).json({ error: 'Error interno' });
  }
};

// Campos por los que se puede ordenar el listado paginado
const CLIENT_SORT_FIELDS = ['identification', 'firstName', 'middleName', 'lastName', 'secondLastName', 'phone', 'createdAt'];
const CLIENT_NULLABLE_SORT_FIELDS = ['middleName', 'secondLastName', 'phone'];

// Cada palabra de la búsqueda debe aparecer en algún campo del cliente o de sus fincas
const buildClientSearch = (search) => {
  const terms = String(search || '').trim().split(/\s+/).filter(Boolean).slice(0, 6);
  return terms.map((term) => {
    const contains = { contains: term, mode: 'insensitive' };
    return {
      OR: [
        { identification: contains },
        { firstName: contains },
        { middleName: contains },
        { lastName: contains },
        { secondLastName: contains },
        { phone: contains },
        { farms: { some: { OR: [{ name: contains }, { vereda: contains }] } } },
      ],
    };
  });
};

// GET /clients                      -> lista completa (selects, formularios, etc.)
// GET /clients?page=1&limit=10&search=...&sortBy=lastName&sortDir=asc -> { data, total, page, totalPages }
const getClients = async (req, res) => {
  try {
    const tenantId = req.user.tenantId;
    const where = req.user.role === 'SUPERADMIN' ? {} : { tenantId };
    const pagination = parsePagination(req.query);

    if (!pagination) {
      const clients = await prisma.client.findMany({
        where,
        select: { ...CLIENT_FIELDS, ...FARMS_INCLUDE },
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      });
      return res.status(200).json(clients.map(serializeClient));
    }

    const searchFilters = buildClientSearch(req.query.search);
    if (searchFilters.length) where.AND = searchFilters;

    const sortBy = CLIENT_SORT_FIELDS.includes(req.query.sortBy) ? req.query.sortBy : null;
    const direction = parseDirection(req.query.sortDir);
    // `nulls` solo se permite en campos opcionales
    const sortValue = CLIENT_NULLABLE_SORT_FIELDS.includes(sortBy) ? { sort: direction, nulls: 'last' } : direction;
    const orderBy = sortBy
      ? [{ [sortBy]: sortValue }, { id: 'asc' }]
      : [{ firstName: 'asc' }, { lastName: 'asc' }, { id: 'asc' }];

    const [clients, total] = await Promise.all([
      prisma.client.findMany({
        where,
        select: { ...CLIENT_FIELDS, ...FARMS_INCLUDE },
        orderBy,
        skip: pagination.skip,
        take: pagination.limit,
      }),
      prisma.client.count({ where }),
    ]);
    return res.status(200).json(paginatedResponse(clients.map(serializeClient), total, pagination));
  } catch (error) {
    return res.status(500).json({ error: 'Error al obtener clientes' });
  }
};

const getClientById = async (req, res) => {
  try {
    const { id } = req.params;
    const where = req.user.role === 'SUPERADMIN' ? { id } : { id, tenantId: req.user.tenantId };
    const client = await prisma.client.findUnique({
      where,
      include: { tenant: true, invoices: true, announcements: true, ...FARMS_INCLUDE },
    });
    if (!client) return res.status(404).json({ error: 'No encontrado' });
    return res.status(200).json(serializeClient(client));
  } catch (error) {
    return res.status(500).json({ error: 'Error al obtener cliente' });
  }
};

const updateClient = async (req, res) => {
  try {
    const { id } = req.params;

    const existingClient = await prisma.client.findUnique({
      where: { id },
      select: { tenantId: true },
    });
    if (!existingClient || (req.user.role !== 'SUPERADMIN' && existingClient.tenantId !== req.user.tenantId)) {
      return res.status(403).json({ error: 'No autorizado' });
    }

    const { data, farms } = validateUpdateClient(req.body);
    const updatedClient = await prisma.$transaction(async (tx) => {
      if (farms !== undefined) {
        // Las fincas no tienen relaciones propias: se reemplaza el conjunto completo
        await tx.farm.deleteMany({ where: { clientId: id } });
        await tx.farm.createMany({
          data: farms.map((farm) => ({ ...farm, clientId: id, tenantId: existingClient.tenantId })),
        });
      }
      return tx.client.update({ where: { id }, data, include: FARMS_INCLUDE });
    });
    return res.status(200).json(serializeClient(updatedClient));
  } catch (error) {
    if (handleClientWriteError(error, res)) return;
    logger.error('Error al actualizar Cliente:', error);
    return res.status(500).json({ error: 'Error al actualizar' });
  }
};

const deleteClient = async (req, res) => {
  try {
    const { id } = req.params;
    const existingClient = await prisma.client.findUnique({ where: { id }, select: { tenantId: true } });

    if (!existingClient || (req.user.role !== 'SUPERADMIN' && existingClient.tenantId !== req.user.tenantId)) {
      return res.status(403).json({ error: 'No autorizado' });
    }

    await prisma.client.delete({ where: { id } });
    return res.status(200).json({ message: 'Cliente eliminado' });
  } catch (error) {
    return res.status(500).json({ error: 'Error al eliminar' });
  }
};

const getPublicClients = async (req, res) => {
  try {
    const clients = await prisma.client.findMany({
      take: 20,
      select: {
        id: true,
        firstName: true,
        lastName: true,
      },
    });
    return res.status(200).json(clients);
  } catch (error) {
    return res.status(500).json({ error: 'Error' });
  }
};

// Función corregida y única (sin duplicados)
const getPublicClientById = async (req, res) => {
  try {
    const { id } = req.params;
    const client = await prisma.client.findUnique({
      where: { id },
      select: {
        id: true,
        identification: true,
        firstName: true,
        middleName: true,
        lastName: true,
        secondLastName: true,
        phone: true,
        email: true,
        tenant: { select: { name: true } }
      }
    });
    if (!client) return res.status(404).json({ error: 'Cliente no encontrado' });
    return res.status(200).json(client);
  } catch (error) {
    return res.status(500).json({ error: 'Error interno del servidor' });
  }
};

const searchClientsByName = async (req, res) => {
  try {
    const { name } = req.query;
    if (!name) return res.status(200).json([]); // Evitar errores si el nombre es vacío

    const terms = name.trim().split(/\s+/);
    const clients = await prisma.client.findMany({
      where: {
        tenantId: req.user.tenantId,
        OR: [
          { firstName: { contains: terms[0], mode: 'insensitive' } },
          { lastName: { contains: terms[0], mode: 'insensitive' } },
          { identification: { contains: terms[0], mode: 'insensitive' } }
        ]
      },
      include: {
        announcements: {
          where: {
            isActive: true,
            remantQuantity: { gt: 0 }
          },
          include: {
            product: true // <--- ¡ESTA ES LA LÍNEA MÁGICA QUE FALTA!
          }
        },
        ...FARMS_INCLUDE,
      }
    });
    return res.status(200).json(clients.map(serializeClient));
  } catch (error) {
    logger.error('Error en búsqueda de clientes:', error);
    return res.status(500).json({ error: 'Error en búsqueda' });
  }
};

module.exports = { 
  createClient, 
  getClients, 
  getClientById, 
  updateClient, 
  deleteClient, 
  getPublicClients, 
  getPublicClientById, 
  searchClientsByName 
};