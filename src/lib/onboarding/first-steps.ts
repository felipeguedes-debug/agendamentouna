import type { PracticeContext } from "@/lib/auth/access";
import type { AccessRole } from "@/lib/auth/permissions";
import { prisma } from "@/lib/db";

/**
 * Primeiros passos (D-112): each role's list on its first access to a practice. Every step
 * ticks itself from what already exists, never from a click, and the list opens on its own
 * until the person closes it in that practice. The user menu opens it again.
 *
 * The base client reads only what is the person's and not the practice's: their own 2FA,
 * their own push subscriptions and the Google links, which cross practices (D-58).
 */

export type FirstStepKey =
  | "two_factor"
  | "professionals"
  | "hours"
  | "types"
  | "team"
  | "google"
  | "whatsapp"
  | "cadence"
  | "patients"
  | "first_patient"
  | "first_appointment"
  | "first_status"
  | "own_google"
  | "phone_app";

export type FirstStep = { key: FirstStepKey; label: string; description: string; href: string; done: boolean };
export type FirstSteps = { title: string; intro: string; steps: FirstStep[] };

type StepText = Omit<FirstStep, "done" | "href">;

const TWO_FACTOR: StepText = {
  key: "two_factor",
  label: "Ative a verificação em duas etapas",
  description: "Em Segurança, no menu do usuário. Protege a agenda e os dados dos pacientes.",
};

const SETUP: StepText[] = [
  TWO_FACTOR,
  { key: "professionals", label: "Cadastre os profissionais", description: "Cada um com as unidades em que atende." },
  { key: "hours", label: "Informe os horários de atendimento", description: "Os intervalos de cada dia, para todos os profissionais." },
  { key: "types", label: "Crie os tipos de atendimento", description: "Duração, valor, quem atende e onde." },
  { key: "team", label: "Convide a equipe", description: "Secretárias e profissionais, cada um com o seu papel." },
  { key: "google", label: "Vincule o Google Agenda", description: "Envie o link a cada profissional. Só fica pronto quando todos vincularem." },
  { key: "whatsapp", label: "Conecte o WhatsApp", description: "A instância de cada profissional, com o QR Code lido no celular." },
  { key: "cadence", label: "Monte a régua de WhatsApp", description: "Os lembretes e a confirmação, ligados aos tipos." },
  { key: "patients", label: "Traga os pacientes", description: "Pela importação da planilha ou um a um." },
];

const SECRETARY: StepText[] = [
  TWO_FACTOR,
  { key: "first_patient", label: "Cadastre um paciente", description: "Com o celular e o consentimento de contato." },
  { key: "first_appointment", label: "Marque um agendamento", description: "No botão Agendar, com o tipo, o profissional e a unidade." },
  { key: "first_status", label: "Mude o status de um agendamento", description: "Confirmado, remarcado ou cancelado, pelo painel do agendamento. Pendências mostra quem falta confirmar." },
];

const PROFESSIONAL: StepText[] = [
  TWO_FACTOR,
  { key: "own_google", label: "Vincule o seu Google Agenda", description: "Pelo link que a conta enviou. Em Meu perfil, escolha os calendários que contam como ocupado." },
  { key: "phone_app", label: "Instale o app no celular", description: "Abra a sua agenda do dia no celular, instale e ligue os avisos de confirmação." },
];

function stepsFor(role: AccessRole): { title: string; intro: string; steps: StepText[] } {
  if (role === "SECRETARY") {
    return { title: "Primeiros passos na agenda", intro: "O dia a dia da agenda em quatro passos. Cada um se marca sozinho quando você fizer.", steps: SECRETARY };
  }
  if (role === "PROFESSIONAL") {
    return { title: "Primeiros passos", intro: "A sua agenda no Google e no celular. Cada passo se marca sozinho quando estiver pronto.", steps: PROFESSIONAL };
  }
  return {
    title: "Primeiros passos da conta",
    intro: "O que falta para a conta funcionar, na ordem do guia de implantação. Cada passo se marca sozinho quando estiver pronto.",
    steps: SETUP,
  };
}

function hrefOf(practiceId: string, key: FirstStepKey) {
  const base = `/conta/${practiceId}`;
  const paths: Record<FirstStepKey, string> = {
    two_factor: "/seguranca",
    professionals: `${base}/profissionais`,
    hours: `${base}/unidades/horarios`,
    types: `${base}/tipos`,
    team: `${base}/usuarios`,
    google: `${base}/profissionais`,
    whatsapp: `${base}/profissionais`,
    cadence: `${base}/regua`,
    patients: `${base}/pacientes/importar`,
    first_patient: `${base}/pacientes`,
    first_appointment: `${base}/agendamentos/novo`,
    first_status: base,
    own_google: `${base}/perfil`,
    phone_app: `/pwa/${practiceId}`,
  };
  return paths[key];
}

async function twoFactorEnabled(userId: string) {
  // Base client: the person's own 2FA, the same in every practice.
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { twoFactorEnabled: true } });
  return Boolean(user?.twoFactorEnabled);
}

async function activeGoogle(connectionIds: (string | null)[]) {
  const ids = connectionIds.flatMap((id) => (id ? [id] : []));
  if (ids.length === 0) return new Set<string>();
  // Base client: a Google link may serve several practices (D-58).
  const connections = await prisma.googleConnection.findMany({ where: { id: { in: ids }, status: "ACTIVE" }, select: { id: true } });
  return new Set(connections.map((connection) => connection.id));
}

async function setupDone(context: PracticeContext): Promise<Partial<Record<FirstStepKey, boolean>>> {
  const { db, user } = context;
  const now = new Date();
  const [professionals, type, teammate, invitation, cadence, patient] = await Promise.all([
    db.professional.findMany({
      where: { active: true },
      select: {
        googleConnectionId: true,
        workingHours: { select: { id: true }, take: 1 },
        whatsappInstance: { select: { status: true } },
      },
    }),
    db.appointmentType.findFirst({ where: { active: true, professionals: { some: {} }, locations: { some: {} } }, select: { id: true } }),
    db.membership.findFirst({ where: { revokedAt: null, userId: { not: user.id } }, select: { id: true } }),
    db.invitation.findFirst({ where: { acceptedAt: null, revokedAt: null, expiresAt: { gt: now } }, select: { id: true } }),
    db.cadence.findFirst({ where: { active: true, appointmentTypes: { some: { active: true } } }, select: { id: true } }),
    db.patient.findFirst({ where: { anonymizedAt: null }, select: { id: true } }),
  ]);
  const google = await activeGoogle(professionals.map((professional) => professional.googleConnectionId));
  // Hours, Google and WhatsApp hold for every active professional, or the practice is not ready.
  const everyone = (ready: (professional: (typeof professionals)[number]) => boolean) => professionals.length > 0 && professionals.every(ready);
  return {
    professionals: professionals.length > 0,
    hours: everyone((professional) => professional.workingHours.length > 0),
    types: Boolean(type),
    team: Boolean(teammate || invitation),
    google: everyone((professional) => Boolean(professional.googleConnectionId && google.has(professional.googleConnectionId))),
    whatsapp: everyone((professional) => professional.whatsappInstance?.status === "CONNECTED"),
    cadence: Boolean(cadence),
    patients: Boolean(patient),
  };
}

async function secretaryDone(context: PracticeContext): Promise<Partial<Record<FirstStepKey, boolean>>> {
  const { db, user } = context;
  // Her own work, from the audit trail: a colleague's patient does not teach her the agenda.
  const actions = await db.auditEvent.findMany({
    where: {
      actorUserId: user.id,
      action: { in: ["patient.created", "patient.imported", "appointment.created", "appointment.imported", "appointment.status_changed"] },
    },
    distinct: ["action"],
    select: { action: true },
  });
  const did = new Set(actions.map((event) => event.action));
  return {
    first_patient: did.has("patient.created") || did.has("patient.imported"),
    first_appointment: did.has("appointment.created") || did.has("appointment.imported"),
    first_status: did.has("appointment.status_changed"),
  };
}

async function professionalDone(context: PracticeContext): Promise<Partial<Record<FirstStepKey, boolean>>> {
  const { db, user } = context;
  const own = await db.professional.findFirst({ where: { userId: user.id }, select: { googleConnectionId: true } });
  const google = await activeGoogle([own?.googleConnectionId ?? null]);
  // Base client: a device's subscription is the person's, tied to their session (D-78).
  const device = await prisma.pushSubscription.findFirst({ where: { userId: user.id }, select: { id: true } });
  return {
    own_google: Boolean(own?.googleConnectionId && google.has(own.googleConnectionId)),
    phone_app: Boolean(device),
  };
}

/** The person's list in this practice, read now. The user menu shows it even after closing. */
export async function loadFirstSteps(context: PracticeContext): Promise<FirstSteps> {
  const { role, practiceId } = context.access;
  const { title, intro, steps } = stepsFor(role);
  const [twoFactor, done] = await Promise.all([
    twoFactorEnabled(context.user.id),
    role === "SECRETARY" ? secretaryDone(context) : role === "PROFESSIONAL" ? professionalDone(context) : setupDone(context),
  ]);
  return {
    title,
    intro,
    steps: steps.map((step) => ({
      ...step,
      href: hrefOf(practiceId, step.key),
      done: step.key === "two_factor" ? twoFactor : Boolean(done[step.key]),
    })),
  };
}

/** The list to open on its own: not closed in this practice and with something left. */
export async function firstStepsToOpen(context: PracticeContext): Promise<FirstSteps | null> {
  const closed = await context.db.firstStepsDismissal.findFirst({ where: { userId: context.user.id }, select: { id: true } });
  if (closed) return null;
  const list = await loadFirstSteps(context);
  return list.steps.every((step) => step.done) ? null : list;
}

/** Closing holds on every device, in this practice only. Closing twice is the same as once. */
export async function dismissFirstSteps(context: PracticeContext) {
  await context.db.firstStepsDismissal.createMany({
    data: [{ practiceId: context.access.practiceId, userId: context.user.id }],
    skipDuplicates: true,
  });
}
