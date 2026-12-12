import { lazy } from "react";
import { Radio } from "lucide-react";
import { defineModule } from "../../types";

/**
 * الووكي توكي (Mohammed 2026-12-12): Planet CRM's «ع السّمع» as it is — channels, live push-to-talk, the log with
 * waveforms, direct chats, management of channels. Every employee opens it (like صفحتي); management manages channels
 * inside it. Replaces the old اللاسلكي and its settings page.
 */
export default defineModule({
  id: "cc-talk",
  status: "ready",
  icon: Radio,
  title: { ar: "ووكي توكي", en: "Walkie-talkie" },
  description: { ar: "اضغط واتكلم: قنوات الفريق والمحادثات المباشرة بالصوت والكتابة", en: "Push to talk: team channels and direct chats" },
  nav: { path: "/walkie", group: "service", order: 13.5, mobile: true },
  routes: [
    { path: "/walkie", element: lazy(() => import("./WalkiePage")) },
    { path: "/radio", element: lazy(() => import("./WalkiePage")) },
  ],
  keywords: ["لاسلكي", "واكي", "ووكي", "توكي", "ع السمع", "مايك", "radio", "walkie", "ptt"],
});
