import "dotenv/config";
import { prisma } from "./db.js";
import { parseMinutes } from "./time.js";

function minutes(value: string): number {
  const parsed = parseMinutes(value);
  if (parsed === null) throw new Error(`Bad time ${value}`);
  return parsed;
}

function hours(masterId: number, days: number[], start: string, end: string) {
  return days.map((weekday) => ({
    masterId,
    weekday,
    startMin: minutes(start),
    endMin: minutes(end),
  }));
}

const faq = [
  {
    category: "hours",
    sortOrder: 10,
    keywords: "hours open sunday saturday closed время работа воскресенье godziny otwarte niedziela",
    questionEn: "When are you open?",
    questionRu: "Когда вы работаете?",
    questionPl: "Kiedy jesteście otwarci?",
    answerEn: "The studio is open on weekdays and Saturday. Sunday is closed. Each specialist has their own hours, and the booking menu only shows times that are still free.",
    answerRu: "Студия работает по будням и в субботу. Воскресенье выходной. У каждого мастера свои часы, а в записи видны только свободные окна.",
    answerPl: "Studio jest otwarte w dni robocze i w sobotę. Niedziela jest wolna. Każdy specjalista ma własne godziny, a w rezerwacji widać tylko wolne terminy.",
  },
  {
    category: "hours",
    sortOrder: 20,
    keywords: "walk-in walk in queue без записи kolejka",
    questionEn: "Do you take walk-ins?",
    questionRu: "Можно прийти без записи?",
    questionPl: "Czy przyjmujecie bez umówienia?",
    answerEn: "Please book in the bot. If you are already nearby, write to a person and we will check for a free slot.",
    answerRu: "Лучше записаться в боте. Если вы уже рядом, напишите человеку — проверим, есть ли окно.",
    answerPl: "Najlepiej umówić się w bocie. Jeśli jesteś już w pobliżu, napisz do człowieka — sprawdzimy wolny termin.",
  },
  {
    category: "prices",
    sortOrder: 30,
    keywords: "price cost how much coloring colouring цена стоимость окрашивание cena cennik koloryzacja ile",
    questionEn: "How much is a visit?",
    questionRu: "Сколько стоит визит?",
    questionPl: "Ile kosztuje wizyta?",
    answerEn: "The price depends on the service. You will see it before you confirm. Coloring is priced for a standard length; the specialist will say if it needs more time.",
    answerRu: "Цена зависит от услуги и видна до подтверждения. Окрашивание указано для стандартной длины; если времени нужно больше, мастер скажет заранее.",
    answerPl: "Cena zależy od usługi. Zobaczysz ją przed potwierdzeniem. Koloryzacja dotyczy standardowej długości; jeśli trzeba więcej czasu, specjalista powie wcześniej.",
  },
  {
    category: "prices",
    sortOrder: 40,
    keywords: "card cash payment карта наличные karta gotowka platnosc",
    questionEn: "Do you take cards?",
    questionRu: "Можно оплатить картой?",
    questionPl: "Czy można płacić kartą?",
    answerEn: "Yes. We take cards and cash at the studio. The bot does not take payment.",
    answerRu: "Да, в студии принимаем карты и наличные. Бот оплату не принимает.",
    answerPl: "Tak, w studio płaci się kartą albo gotówką. Bot nie pobiera płatności.",
  },
  {
    category: "location",
    sortOrder: 50,
    keywords: "address location metro warsaw адрес метро adres dojazd",
    questionEn: "Where are you?",
    questionRu: "Где вы находитесь?",
    questionPl: "Gdzie jesteście?",
    answerEn: "Studio Nova, ul. Marszałkowska 84, 00-514 Warsaw. Entrance from the courtyard, second floor. A short walk from Centrum metro.",
    answerRu: "Studio Nova, ul. Marszałkowska 84, 00-514 Warszawa. Вход со двора, второй этаж. Недалеко от метро Centrum.",
    answerPl: "Studio Nova, ul. Marszałkowska 84, 00-514 Warszawa. Wejście od podwórza, drugie piętro. Krótki spacer od metra Centrum.",
  },
  {
    category: "location",
    sortOrder: 60,
    keywords: "parking car парковка samochod",
    questionEn: "Is there parking?",
    questionRu: "Есть ли парковка?",
    questionPl: "Czy jest parking?",
    answerEn: "There is paid street parking nearby. We do not have a private lot.",
    answerRu: "Рядом платная уличная парковка. Своей стоянки у студии нет.",
    answerPl: "W pobliżu jest płatny parking uliczny. Studio nie ma własnego parkingu.",
  },
  {
    category: "policy",
    sortOrder: 70,
    keywords: "cancel reschedule move отмена перенос odwolanie przeniesienie",
    questionEn: "Can I cancel or move my visit?",
    questionRu: "Можно отменить или перенести визит?",
    questionPl: "Czy mogę odwołać albo przenieść wizytę?",
    answerEn: "Yes, in My visits, at least 3 hours before the start. After that, use Talk to a person so the specialist can try to fill the time.",
    answerRu: "Да, в разделе «Мои визиты», не позднее чем за 3 часа. Позже напишите человеку, чтобы мастер мог отдать окно другому.",
    answerPl: "Tak, w Moich wizytach, co najmniej 3 godziny przed rozpoczęciem. Później napisz do człowieka, żeby specjalista mógł oddać termin.",
  },
  {
    category: "policy",
    sortOrder: 80,
    keywords: "late delay wait опаздываю spoznienie",
    questionEn: "What if I am late?",
    questionRu: "Что если я опаздываю?",
    questionPl: "Co jeśli się spóźnię?",
    answerEn: "We can wait about 10 minutes. After that the slot may be released. Message a person if you are on the way.",
    answerRu: "Можем подождать около 10 минут. Дальше окно могут отдать другому. Если вы уже едете, напишите человеку.",
    answerPl: "Możemy poczekać około 10 minut. Potem termin może zostać zwolniony. Jeśli jesteś w drodze, napisz do człowieka.",
  },
];

async function main(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.error("DATABASE_URL is missing");
    process.exit(1);
  }

  const existing = await prisma.service.count();
  if (existing > 0) {
    console.log("Catalog already present, skipping seed.");
    return;
  }

  const haircut = await prisma.service.create({
    data: { nameEn: "Haircut", nameRu: "Стрижка", namePl: "Strzyżenie", durationMin: 45, priceCents: 8000 },
  });
  const beard = await prisma.service.create({
    data: { nameEn: "Beard trim", nameRu: "Коррекция бороды", namePl: "Strzyżenie brody", durationMin: 30, priceCents: 5000 },
  });
  const color = await prisma.service.create({
    data: { nameEn: "Hair coloring", nameRu: "Окрашивание", namePl: "Koloryzacja", durationMin: 90, priceCents: 22000 },
  });
  const manicure = await prisma.service.create({
    data: { nameEn: "Manicure", nameRu: "Маникюр", namePl: "Manicure", durationMin: 60, priceCents: 9000 },
  });

  const anna = await prisma.master.create({ data: { name: "Anna Kowalska" } });
  const marek = await prisma.master.create({ data: { name: "Marek Nowak" } });
  const olga = await prisma.master.create({ data: { name: "Olga Wiśniewska" } });

  await prisma.masterService.createMany({
    data: [
      { masterId: anna.id, serviceId: haircut.id },
      { masterId: anna.id, serviceId: color.id },
      { masterId: anna.id, serviceId: manicure.id },
      { masterId: marek.id, serviceId: haircut.id },
      { masterId: marek.id, serviceId: beard.id },
      { masterId: olga.id, serviceId: color.id },
      { masterId: olga.id, serviceId: manicure.id },
    ],
  });

  await prisma.workingHours.createMany({
    data: [
      ...hours(anna.id, [1, 2, 3, 4, 5], "09:00", "17:00"),
      ...hours(anna.id, [6], "10:00", "14:00"),
      ...hours(marek.id, [2, 3, 4, 5, 6], "10:00", "18:00"),
      ...hours(olga.id, [3, 4, 5], "11:00", "19:00"),
      ...hours(olga.id, [6], "10:00", "15:00"),
    ],
  });

  await prisma.faqItem.createMany({ data: faq });
  console.log("Seeded services, specialists, hours, and FAQ.");
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
