import { lazy } from "react";
import { MessageCircle } from "lucide-react";
import { defineModule } from "../../types";

/**
 * الشات (Mohammed 2026-12-12): Planet CRM's WhatsApp-style chat as it is — groups, direct chats, replies, reactions,
 * voice notes, files and pictures, mentions, pins, starred messages, read ticks, topics. Every employee opens it.
 */
export default defineModule({
  id: "cc-chat",
  status: "ready",
  icon: MessageCircle,
  title: { ar: "الشات", en: "Chat" },
  description: { ar: "محادثات الفريق زي الواتساب: جروبات ورسايل خاصة وصور وفويس", en: "Team chat: groups, direct messages, pictures and voice notes" },
  nav: { path: "/chats", group: "service", order: 13.4, mobile: true },
  routes: [{ path: "/chats", element: lazy(() => import("./ChatPage")) }],
  keywords: ["شات", "دردشة", "محادثة", "رسايل", "واتساب", "chat", "messages"],
});
