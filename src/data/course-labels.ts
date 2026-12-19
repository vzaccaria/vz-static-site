import type { CourseEvent } from "./course-manifests";

export type CourseLabels = {
  teaching: string;
  edition: string;
  editionsNav: (shortTitle: string) => string;
  institution: string;
  staff: string;
  weeklyClasses: string;
  room: string;
  nextClass: string;
  announcements: string;
  schedule: string;
  classesByStatus: string;
  status: Record<CourseEvent["status"], string>;
  scheduleCaption: (shortTitle: string, academicYear: string) => string;
  columns: { date: string; type: string; topic: string; room: string; materials: string };
  next: string;
  download: string;
  open: string;
  scheduleEmpty: string;
  resources: string;
  onlineNotes: string;
  folder: string;
  pdf: string;
  file: string;
  kinds: Record<CourseEvent["kind"], string>;
  materials: { slides: string; notes: string; recording: string };
  roles: Record<string, string>;
};

const en: CourseLabels = {
  teaching: "Teaching",
  edition: "Edition",
  editionsNav: (shortTitle) => `${shortTitle} course editions`,
  institution: "Institution",
  staff: "Staff",
  weeklyClasses: "Weekly classes",
  room: "Room",
  nextClass: "Next class",
  announcements: "Announcements",
  schedule: "Schedule",
  classesByStatus: "Classes by status",
  status: {
    completed: "completed",
    scheduled: "scheduled",
    tentative: "tentative",
    cancelled: "cancelled",
  },
  scheduleCaption: (shortTitle, academicYear) => `${shortTitle} ${academicYear} schedule`,
  columns: { date: "Date", type: "Type", topic: "Topic", room: "Room", materials: "Materials" },
  next: "Next",
  download: "Download",
  open: "Open",
  scheduleEmpty: "The detailed schedule has not been published yet.",
  resources: "Resources",
  onlineNotes: "Online",
  folder: "Folder",
  pdf: "PDF",
  file: "File",
  kinds: { lecture: "Lecture", laboratory: "Lab", seminar: "Seminar", deadline: "Deadline" },
  materials: { slides: "Slides", notes: "Notes", recording: "Video" },
  roles: {},
};

const it: CourseLabels = {
  teaching: "Didattica",
  edition: "Edizione",
  editionsNav: (shortTitle) => `Edizioni del corso ${shortTitle}`,
  institution: "Ateneo",
  staff: "Docenti",
  weeklyClasses: "Orario settimanale",
  room: "Aula",
  nextClass: "Prossima lezione",
  announcements: "Avvisi",
  schedule: "Calendario",
  classesByStatus: "Lezioni per stato",
  status: {
    completed: "svolte",
    scheduled: "in programma",
    tentative: "da confermare",
    cancelled: "annullate",
  },
  scheduleCaption: (shortTitle, academicYear) => `Calendario ${shortTitle} ${academicYear}`,
  columns: { date: "Data", type: "Tipo", topic: "Argomento", room: "Aula", materials: "Materiale" },
  next: "Prossima",
  download: "Scarica",
  open: "Apri",
  scheduleEmpty: "Il calendario dettagliato non è ancora stato pubblicato.",
  resources: "Materiale",
  onlineNotes: "Online",
  folder: "Cartella",
  pdf: "PDF",
  file: "File",
  kinds: {
    lecture: "Lezione",
    laboratory: "Laboratorio",
    seminar: "Seminario",
    deadline: "Scadenza",
  },
  materials: { slides: "Slide", notes: "Dispense", recording: "Video" },
  roles: {
    "course-instructor": "docente",
    "additional-instructor": "docente",
    "teaching-assistant": "esercitatore",
  },
};

export function courseLabels(locale: string): CourseLabels {
  return locale.split("-")[0] === "it" ? it : en;
}

export function courseRoleLabel(labels: CourseLabels, role: string) {
  return labels.roles[role] ?? role.replaceAll("-", " ");
}
