import { prisma } from './prisma';

async function main() {
  await prisma.user.upsert({
    where: { email: 'demo@mindmirror.invalid' },
    update: { name: 'Mira Example (fictional demo)' },
    create: {
      email: 'demo@mindmirror.invalid',
      name: 'Mira Example (fictional demo)',
    },
  });
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
