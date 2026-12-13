import { prisma } from "./db.js";

export async function findOpenTicket(userId: string) {
  return prisma.ticket.findFirst({
    where: { userId, status: "open" },
    orderBy: { id: "desc" },
  });
}

export async function openTicket(userId: string) {
  const existing = await findOpenTicket(userId);
  if (existing) return existing;
  return prisma.ticket.create({ data: { userId } });
}

/** Returns the ticket only when this call actually closed it. */
export async function closeTicket(id: number) {
  const updated = await prisma.ticket.updateMany({
    where: { id, status: "open" },
    data: { status: "closed", closedAt: new Date() },
  });
  if (updated.count !== 1) return null;
  return prisma.ticket.findUnique({ where: { id }, include: { user: true } });
}
