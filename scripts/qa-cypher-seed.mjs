import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const end = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
const start = new Date(Date.now() - 24 * 60 * 60 * 1000);

async function main() {
  const existing = await prisma.lyricCompetition.findFirst({
    where: { is_active: true },
  });
  if (existing) {
    console.log("Active competition already exists:", existing.id);
    return;
  }
  const comp = await prisma.lyricCompetition.create({
    data: {
      title: "Best Lyrics — Cypher 01",
      description: "Drop your hardest bars. Let the community decide.",
      shortDescription: "Write. Compete. Win.",
      type: "best_lyrics",
      status: "published",
      is_active: true,
      startDate: start,
      endDate: end,
      submissionDeadline: end,
      rules: {
        create: {
          minLength: 8,
          maxLength: 500,
          originalityRequired: true,
          maxSubmissionsPerUser: 3,
        },
      },
      prizes: {
        create: [
          {
            position: 1,
            name: "First Place",
            cashAmount: 500,
            description: "Cash + feature",
          },
        ],
      },
    },
  });
  console.log("Created competition:", comp.id);
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
