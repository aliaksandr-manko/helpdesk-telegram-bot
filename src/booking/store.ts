import { Prisma } from "@prisma/client";
import { prisma } from "../db.js";
import { canChange } from "./availability.js";

export type SaveResult = { ok: true; id: number } | { ok: false; reason: "taken" | "missing" };

function isSerializationConflict(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2034";
}

export async function saveBooking(input: {
  userId: string;
  serviceId: number;
  masterId: number;
  startsAt: Date;
  endsAt: Date;
  rescheduleId?: number;
}): Promise<SaveResult> {
  if (input.endsAt.getTime() <= input.startsAt.getTime()) return { ok: false, reason: "missing" };

  // Serializable so two customers cannot confirm the same slot.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await prisma.$transaction(
        (tx) => writeBooking(tx, input),
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (err) {
      if (isSerializationConflict(err) && attempt < 2) continue;
      throw err;
    }
  }
  return { ok: false, reason: "taken" };
}

async function writeBooking(
  tx: Prisma.TransactionClient,
  input: {
    userId: string;
    serviceId: number;
    masterId: number;
    startsAt: Date;
    endsAt: Date;
    rescheduleId?: number;
  },
): Promise<SaveResult> {
  const service = await tx.service.findFirst({ where: { id: input.serviceId, active: true } });
  const master = await tx.master.findFirst({ where: { id: input.masterId, active: true } });
  const link = await tx.masterService.findUnique({
    where: { masterId_serviceId: { masterId: input.masterId, serviceId: input.serviceId } },
  });
  if (!service || !master || !link) return { ok: false, reason: "missing" };

  const clash = await tx.booking.findFirst({
    where: {
      masterId: input.masterId,
      status: "confirmed",
      startsAt: { lt: input.endsAt },
      endsAt: { gt: input.startsAt },
      ...(input.rescheduleId ? { id: { not: input.rescheduleId } } : {}),
    },
  });
  if (clash) return { ok: false, reason: "taken" };

  if (input.rescheduleId) {
    const updated = await tx.booking.updateMany({
      where: {
        id: input.rescheduleId,
        userId: input.userId,
        status: "confirmed",
        masterId: input.masterId,
        serviceId: input.serviceId,
      },
      data: {
        startsAt: input.startsAt,
        endsAt: input.endsAt,
        reminder24hSent: false,
        reminder2hSent: false,
      },
    });
    if (updated.count !== 1) return { ok: false, reason: "missing" };
    return { ok: true, id: input.rescheduleId };
  }

  const created = await tx.booking.create({
    data: {
      userId: input.userId,
      serviceId: input.serviceId,
      masterId: input.masterId,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
    },
  });
  return { ok: true, id: created.id };
}

export async function cancelOwnedBooking(userId: string, id: number, now: Date, noticeMs: number) {
  const booking = await prisma.booking.findFirst({
    where: { id, userId, status: "confirmed" },
  });
  if (!booking) return { ok: false as const, reason: "missing" as const };
  if (!canChange(booking.startsAt, now, noticeMs)) return { ok: false as const, reason: "late" as const };

  const updated = await prisma.booking.updateMany({
    where: { id, userId, status: "confirmed" },
    data: { status: "cancelled" },
  });
  if (updated.count !== 1) return { ok: false as const, reason: "missing" as const };
  return { ok: true as const };
}
