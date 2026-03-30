"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getMediatorById } from "@/lib/mediators";

type Role = "husband" | "wife" | "bot";

interface Message {
  id: string;
  role: Role;
  text: string;
  verdict?: { winner: "husband" | "wife" };
}

interface DbMessage {
  id: string;
  room_id: string;
  role: Role;
  text: string;
  verdict_winner?: "husband" | "wife";
  created_at: string;
}

const ROLE_STYLES: Record<Role, { bubble: string; label: string; align: string }> = {
  husband: {
    bubble: "bg-blue-100 text-blue-900",
    label: "Husband",
    align: "items-start",
  },
  wife: {
    bubble: "bg-rose-100 text-rose-900",
    label: "Wife",
    align: "items-end",
  },
  bot: {
    bubble: "bg-amber-50 text-amber-900 border border-amber-200 italic",
    label: "Mediator",
    align: "items-center",
  },
};

function dbToMessage(row: DbMessage): Message {
  return {
    id: row.id,
    role: row.role,
    text: row.text,
    verdict: row.verdict_winner ? { winner: row.verdict_winner } : undefined,
  };
}

async function callMediator(
  messages: Message[],
  verdict: boolean,
  onChunk: (chunk: string) => void,
  mediatorId: string = "drphil"
): Promise<string> {
  const res = await fetch("/api/mediate", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      messages: messages.filter((m) => m.role !== "bot"),
      verdict,
      mediatorId,
    }),
  });

  if (!res.ok || !res.body) return "";

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = decoder.decode(value);
    full += chunk;
    onChunk(chunk);
  }

  return full;
}

function FairFightLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 88 56" className={className} xmlns="http://www.w3.org/2000/svg" aria-label="Fair Fight">
      <rect x="1" y="1" width="52" height="38" rx="10" fill="#3b82f6" />
      <path d="M10,39 L24,39 L8,53 Z" fill="#3b82f6" />
      <rect x="35" y="1" width="52" height="38" rx="10" fill="#f43f5e" />
      <path d="M64,39 L78,39 L80,53 Z" fill="#f43f5e" />
      <circle cx="18" cy="20" r="3.5" fill="white" opacity="0.7" />
      <circle cx="29" cy="20" r="3.5" fill="white" opacity="0.7" />
      <circle cx="40" cy="20" r="3.5" fill="white" opacity="0.7" />
      <circle cx="48" cy="20" r="3.5" fill="white" opacity="0.7" />
      <circle cx="59" cy="20" r="3.5" fill="white" opacity="0.7" />
      <circle cx="70" cy="20" r="3.5" fill="white" opacity="0.7" />
    </svg>
  );
}

function DrPhilIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} xmlns="http://www.w3.org/2000/svg">
      {/* Bald head */}
      <ellipse cx="16" cy="11" rx="7" ry="8" />
      {/* Ears */}
      <ellipse cx="9" cy="12" rx="1.5" ry="2" />
      <ellipse cx="23" cy="12" rx="1.5" ry="2" />
      {/* Mustache */}
      <path d="M12 19.5 Q14 21.5 16 20 Q18 21.5 20 19.5 Q18 22 16 21 Q14 22 12 19.5Z" className="fill-current" />
      {/* Shoulders */}
      <path d="M7 32 Q7 24 16 24 Q25 24 25 32Z" />
    </svg>
  );
}

function VerdictCard({ text, winner, mediatorId }: { text: string; winner: "husband" | "wife"; mediatorId: string }) {
  return (
    <div className="flex flex-col items-center gap-3 w-full px-2">
      <div className="max-w-lg w-full px-4 py-3 rounded-2xl bg-amber-50 border border-amber-300 text-amber-900 text-sm leading-relaxed text-center italic">
        {text}
      </div>
      <div className="flex items-center gap-3 w-full max-w-lg justify-center">
        <span className={`flex-1 text-center py-2 rounded-xl font-bold text-sm ${
          winner === "husband" ? "bg-red-100 text-red-800 border border-red-300" : "bg-green-100 text-green-800 border border-green-300"
        }`}>
          Husband — {winner === "husband" ? "✗ WRONG" : "✓ RIGHT"}
        </span>
        <span className={`flex-1 text-center py-2 rounded-xl font-bold text-sm ${
          winner === "wife" ? "bg-red-100 text-red-800 border border-red-300" : "bg-green-100 text-green-800 border border-green-300"
        }`}>
          Wife — {winner === "wife" ? "✗ WRONG" : "✓ RIGHT"}
        </span>
      </div>
      <span className="flex items-center gap-1.5 text-xs text-slate-400">
        {getMediatorById(mediatorId).emoji} {getMediatorById(mediatorId).name}&apos;s Ruling
      </span>
    </div>
  );
}

function getOrAssignRole(roomId: string, urlRole: string | null): "husband" | "wife" | null {
  const key = `role_${roomId}`;
  const saved = localStorage.getItem(key) as "husband" | "wife" | null;
  if (saved) return saved;
  if (urlRole === "husband" || urlRole === "wife") {
    localStorage.setItem(key, urlRole);
    return urlRole;
  }
  return null;
}

export default function ChatRoom({ roomId }: { roomId: string }) {
  const searchParams = useSearchParams();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [myRole, setMyRole] = useState<"husband" | "wife" | null>(null);
  const [botTyping, setBotTyping] = useState(false);

  const [copied, setCopied] = useState(false);
  const [newFightState, setNewFightState] = useState<"idle" | "requesting" | "receiving" | "declined">("idle");
  const [sessionEnded, setSessionEnded] = useState(false);
  const [takenRoles, setTakenRoles] = useState<Set<string>>(new Set());
  const [verdictState, setVerdictState] = useState<"idle" | "requesting" | "receiving" | "declined">("idle");
  const [verdictRequester, setVerdictRequester] = useState<"husband" | "wife" | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const botMessageRef = useRef<{ id: string; text: string } | null>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const messagesRef = useRef<Message[]>([]);
  const runMediatorRef = useRef<(msgs: Message[], verdict: boolean) => Promise<void>>(() => Promise.resolve());

  const [mediatorId, setMediatorId] = useState(searchParams.get("mediator") ?? "drphil");

  // Assign role on mount and track last room
  useEffect(() => {
    const urlRole = searchParams.get("role");
    const role = getOrAssignRole(roomId, urlRole);
    setMyRole(role);
    localStorage.setItem("last_room", roomId);
    const urlMediator = searchParams.get("mediator");
    if (urlMediator) {
      localStorage.setItem(`mediator_${roomId}`, urlMediator);
      setMediatorId(urlMediator);
    } else {
      const saved = localStorage.getItem(`mediator_${roomId}`);
      if (saved) setMediatorId(saved);
    }
  }, [roomId, searchParams]);

  // Track presence whenever role is set
  useEffect(() => {
    if (myRole && channelRef.current) {
      channelRef.current.track({ role: myRole });
    }
  }, [myRole]);

  // Keep refs in sync
  useEffect(() => { messagesRef.current = messages; }, [messages]);
  useEffect(() => { runMediatorRef.current = runMediator; });

  // Load existing messages and subscribe to new ones
  useEffect(() => {
    // Load existing messages
    supabase
      .from("messages")
      .select("*")
      .eq("room_id", roomId)
      .order("created_at", { ascending: true })
      .then(({ data, error }) => {
        if (error) console.error("Load error:", error);
        if (data) setMessages(data.map(dbToMessage));
      });

    // Subscribe to new messages
    const channel = supabase
      .channel(`room:${roomId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` },
        (payload) => {
          console.log("Realtime INSERT:", payload.new);
          const incoming = dbToMessage(payload.new as DbMessage);
          if (botMessageRef.current && incoming.role === "bot") return;
          setMessages((prev) => {
            if (prev.find((m) => m.id === incoming.id)) return prev;
            return [...prev, incoming];
          });
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` },
        (payload) => {
          const updated = dbToMessage(payload.new as DbMessage);
          setMessages((prev) => prev.map((m) => m.id === updated.id ? updated : m));
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` },
        () => { setMessages([]); }
      )
      .on("broadcast", { event: "verdict_request" }, ({ payload }) => {
        setVerdictRequester(payload.by);
        setVerdictState("receiving");
      })
      .on("broadcast", { event: "verdict_accepted" }, () => {
        setVerdictState("idle");
        setVerdictRequester(null);
        runMediatorRef.current(messagesRef.current, true);
      })
      .on("broadcast", { event: "verdict_declined" }, () => {
        setVerdictState("declined");
        setVerdictRequester(null);
        setTimeout(() => setVerdictState("idle"), 3000);
      })
      .on("broadcast", { event: "new_fight_request" }, () => {
        setNewFightState("receiving");
      })
      .on("broadcast", { event: "new_fight_accepted" }, async () => {
        setNewFightState("idle");
        setSessionEnded(false);
        await supabase.from("messages").delete().eq("room_id", roomId);
        setMessages([]);
      })
      .on("broadcast", { event: "new_fight_declined" }, () => {
        setNewFightState("declined");
        setTimeout(() => setNewFightState("idle"), 3000);
      })
      .on("broadcast", { event: "session_ended" }, () => {
        setSessionEnded(true);
      })
      .on("broadcast", { event: "bot_typing" }, ({ payload }) => {
        setBotTyping(payload.typing);
      })
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<{ role: string }>();
        const roles = new Set(Object.values(state).flatMap((s) => s.map((p) => p.role)));
        setTakenRoles(roles);
      })
      .subscribe((status) => console.log("Realtime status:", status));

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [roomId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, botTyping]);

  const copyLink = useCallback(() => {
    const oppositeRole = myRole === "husband" ? "wife" : "husband";
    navigator.clipboard.writeText(`${window.location.origin}/room/${roomId}?role=${oppositeRole}&mediator=${mediatorId}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [roomId, myRole]);

  async function saveMessage(role: Role, text: string, verdictWinner?: "husband" | "wife"): Promise<string> {
    const { data, error } = await supabase
      .from("messages")
      .insert({ room_id: roomId, role, text, verdict_winner: verdictWinner ?? null })
      .select("id")
      .single();
    if (error) console.error("Insert error:", error);
    return data?.id ?? crypto.randomUUID();
  }

  async function runMediator(currentMessages: Message[], verdictMode: boolean) {
    if (botTyping) return;
    setBotTyping(true);
    channelRef.current?.send({ type: "broadcast", event: "bot_typing", payload: { typing: true } });

    let botText = "";
    let localBotId = crypto.randomUUID();
    botMessageRef.current = { id: localBotId, text: "" };

    const full = await callMediator(currentMessages, verdictMode, (chunk) => {
      botText += chunk;
      if (!verdictMode && botText.trimStart().startsWith("PASS")) return;

      const displayText = botText.replace(/^RULING:(HUSBAND|WIFE)\n?/i, "").trim();
      if (!displayText) return;

      botMessageRef.current = { id: localBotId, text: displayText };

      setMessages((prev) => {
        const existing = prev.find((m) => m.id === localBotId);
        if (existing) return prev.map((m) => m.id === localBotId ? { ...m, text: displayText } : m);
        return [...prev, { id: localBotId, role: "bot", text: displayText }];
      });
    }, mediatorId);

    if (!verdictMode && (full.trim() === "PASS" || full.trim() === "")) {
      setMessages((prev) => prev.filter((m) => m.id !== localBotId));
      botMessageRef.current = null;
      setBotTyping(false);
      return;
    }

    // Persist to Supabase
    const rulingMatch = full.match(/^RULING:(HUSBAND|WIFE)/i);
    const winner = rulingMatch ? (rulingMatch[1].toLowerCase() as "husband" | "wife") : undefined;
    const displayText = full.replace(/^RULING:(HUSBAND|WIFE)\n?/i, "").trim();

    const savedId = await saveMessage("bot", displayText, winner);

    // Replace local temp message with saved one
    setMessages((prev) =>
      prev.map((m) =>
        m.id === localBotId
          ? { ...m, id: savedId, text: displayText, verdict: winner ? { winner } : undefined }
          : m
      )
    );

    botMessageRef.current = null;
    setBotTyping(false);
    channelRef.current?.send({ type: "broadcast", event: "bot_typing", payload: { typing: false } });

    if (winner) {
      setTimeout(() => {
        setSessionEnded(true);
        channelRef.current?.send({ type: "broadcast", event: "session_ended", payload: {} });
      }, 1500);
    }
  }

  async function handleVerdictRequest() {
    if (!channelRef.current || verdictState !== "idle") return;
    setVerdictState("requesting");
    await channelRef.current.send({
      type: "broadcast",
      event: "verdict_request",
      payload: { by: myRole },
    });
  }

  async function handleVerdictAccept() {
    if (!channelRef.current) return;
    setVerdictState("idle");
    setVerdictRequester(null);
    await channelRef.current.send({
      type: "broadcast",
      event: "verdict_accepted",
      payload: {},
    });
  }

  async function handleVerdictDecline() {
    if (!channelRef.current) return;
    setVerdictState("idle");
    setVerdictRequester(null);
    await channelRef.current.send({
      type: "broadcast",
      event: "verdict_declined",
      payload: {},
    });
  }

  async function handleDebugRound() {
    if (botTyping || sessionEnded) return;
    const scenarios = [
      ["I never said she could buy it. I was asleep.", "You literally nodded. That counts."],
      ["I did the dishes last week so we're even.", "Rinsing one cup is not doing the dishes."],
      ["I was only five minutes late. That's basically on time.", "You were 40 minutes late. I have the texts."],
      ["I told you I didn't want a big birthday thing.", "You say that every year and then sulk when nothing happens."],
      ["I never said I hated your mother. I said she was a lot.", "That's the same thing and you know it."],
      ["The thermostat is fine where it is.", "It is 64 degrees. I can see my breath."],
      ["I mentioned the work trip in passing like two months ago.", "You did not. I would have remembered that."],
      ["I was just being friendly. It wasn't flirting.", "You gave him your number. That's not friendly, that's a sequel."],
      ["I didn't forget our anniversary. I was planning something.", "It's 11pm and you just asked me what day it is."],
      ["The dog loves sleeping in the bed. You're being cruel.", "The dog has its own bed. A better bed. An orthopedic bed."],
    ];
    const [husbandText, wifeText] = scenarios[Math.floor(Math.random() * scenarios.length)];
    const husbandId = await saveMessage("husband", husbandText);
    const wifeId = await saveMessage("wife", wifeText);
    const seeded: Message[] = [
      { id: husbandId, role: "husband", text: husbandText },
      { id: wifeId, role: "wife", text: wifeText },
    ];
    setMessages((prev) => {
      const existingIds = new Set(prev.map((m) => m.id));
      return [...prev, ...seeded.filter((m) => !existingIds.has(m.id))];
    });
    await runMediator([...messages, ...seeded], true);
  }

  async function handleSend() {
    const text = input.trim();
    if (!text || botTyping || !myRole) return;
    setInput("");

    const id = await saveMessage(myRole, text);
    const newMessage: Message = { id, role: myRole, text };
    const updated = [...messages, newMessage];
    setMessages(updated);

    const nonBot = updated.filter((m) => m.role !== "bot");
    if (nonBot.length >= 2) {
      const husbandCount = nonBot.filter((m) => m.role === "husband").length;
      const wifeCount = nonBot.filter((m) => m.role === "wife").length;
      const autoVerdict = husbandCount >= 3 && wifeCount >= 3;
      await runMediator(updated, autoVerdict);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  const humanMessages = messages.filter((m) => m.role !== "bot");

  return (
    <div className="relative flex flex-col h-[100dvh] overflow-hidden bg-slate-50">
      {/* Header */}
      <header className="grid grid-cols-3 items-center px-3 py-2.5 bg-slate-900 border-b border-slate-700 shadow-sm shrink-0">
        {/* Left — brand */}
        <div>
          <a href="/" className="flex items-center gap-2 hover:opacity-80 transition-opacity">
            <FairFightLogo className="w-8 h-auto" />
            <span className="text-base font-black text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-rose-400">
              Fair Fight
            </span>
          </a>
        </div>

        {/* Center — room code + copy */}
        <div className="flex flex-col items-center">
          <div className="flex items-center gap-1.5">
            <span className="hidden sm:inline text-[10px] text-slate-500 uppercase tracking-widest">Join Code</span>
            <span className="font-mono text-xs font-bold tracking-[0.2em] text-white">
              {roomId}
            </span>
          </div>
          <a
            href={`/room/${roomId}?role=${myRole === "husband" ? "wife" : "husband"}`}
            onClick={(e) => { e.preventDefault(); copyLink(); }}
            className="text-[10px] text-blue-400 hover:text-blue-300 transition-colors"
          >
            {copied ? "✓ Copied!" : "Copy invite link"}
          </a>
        </div>

        {/* Right — verdict + live */}
        <div className="flex items-center justify-end gap-2">
          <button
            onClick={handleDebugRound}
            disabled={botTyping || sessionEnded}
            className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-orange-700/60 text-orange-300 border border-orange-600 hover:bg-orange-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
            title="Debug: run one round with a verdict"
          >
            🐛
          </button>
          <button
            onClick={handleVerdictRequest}
            disabled={botTyping || humanMessages.length < 2 || verdictState !== "idle" || sessionEnded}
            className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg disabled:cursor-not-allowed transition-colors ${
              humanMessages.length < 2 || sessionEnded ? "invisible" : ""
            } ${
              verdictState === "declined"
                ? "bg-red-900/50 text-red-400 border border-red-700"
                : "bg-slate-700 text-white hover:bg-slate-600 disabled:opacity-40"
            }`}
          >
            <span className="sm:hidden">{verdictState === "requesting" ? "..." : verdictState === "declined" ? "Declined" : "Verdict"}</span>
            <span className="hidden sm:inline">{verdictState === "requesting" ? "Waiting..." : verdictState === "declined" ? "They said not yet" : "Skip to Verdict"}</span>
          </button>
          <div className="flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-green-400" />
            <span className="hidden sm:inline text-xs text-slate-500">Live</span>
          </div>
        </div>
      </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto flex flex-col min-h-0">
        {/* Column headers */}
        <div className="flex sticky top-0 z-10 border-b border-slate-200">
          <div className="flex-1 flex flex-col items-center gap-0.5 bg-blue-50 py-2">
            <svg viewBox="0 0 24 24" className="w-6 h-6 sm:w-8 sm:h-8 fill-blue-300" xmlns="http://www.w3.org/2000/svg">
              <circle cx="12" cy="5" r="3.5" />
              <path d="M9 10h6l1 5h-2l-.5 6h-3L10 15H8l1-5z" />
            </svg>
            <span className="text-xs font-semibold text-blue-700">Husband</span>
          </div>
          <div className="w-px bg-slate-200" />
          <div className="flex-1 flex flex-col items-center gap-0.5 bg-rose-50 py-2">
            <svg viewBox="0 0 24 24" className="w-6 h-6 sm:w-8 sm:h-8 fill-rose-300" xmlns="http://www.w3.org/2000/svg">
              <circle cx="12" cy="5" r="3.5" />
              <path d="M9 10h6l.5 4H17l-2 7h-2l-.5-4h-1l-.5 4H9L7 14h1.5L9 10z" />
            </svg>
            <span className="text-xs font-semibold text-rose-700">Wife</span>
          </div>
        </div>

        {messages.length === 0 && (
          <p className="text-center text-slate-400 text-sm mt-12 px-4">
            Start the conversation. {getMediatorById(mediatorId).name} will step in when needed.
          </p>
        )}

        {messages.map((msg) => {
          if (msg.role === "bot" && msg.verdict) {
            return (
              <div key={msg.id} className="flex justify-center px-4 py-3 border-b border-slate-100 bg-amber-50/40">
                <VerdictCard text={msg.text} winner={msg.verdict.winner} mediatorId={mediatorId} />
              </div>
            );
          }

          if (msg.role === "bot") {
            return (
              <div key={msg.id} className="flex flex-col items-center gap-1 px-4 py-3 border-b border-slate-100 bg-amber-50/40">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs font-medium text-amber-700">{getMediatorById(mediatorId).emoji} {getMediatorById(mediatorId).name}</span>
                </div>
                <div className="max-w-sm w-full px-4 py-2.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-sm leading-relaxed text-center italic">
                  {msg.text}
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className="flex border-b border-slate-100">
              <div className="flex-1 bg-blue-50/30 px-3 py-2.5">
                {msg.role === "husband" && (
                  <div className="bg-blue-100 text-blue-900 px-3 py-2 rounded-xl text-sm leading-relaxed">
                    {msg.text}
                  </div>
                )}
              </div>
              <div className="w-px bg-slate-200" />
              <div className="flex-1 bg-rose-50/30 px-3 py-2.5">
                {msg.role === "wife" && (
                  <div className="bg-rose-100 text-rose-900 px-3 py-2 rounded-xl text-sm leading-relaxed">
                    {msg.text}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {sessionEnded && (
          <div className="flex flex-col items-center gap-4 px-6 py-8 mx-3 my-4 bg-white rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex flex-col items-center gap-1">
              <span className="text-2xl">⚖️</span>
              <p className="text-base font-black text-slate-900 tracking-tight">Fight over.</p>
              <p className="text-sm text-slate-500">
                {newFightState === "receiving"
                  ? "The other person wants a rematch. Are you in?"
                  : newFightState === "requesting"
                  ? "Waiting for the other person..."
                  : newFightState === "declined"
                  ? "They're not ready for a rematch."
                  : "Want another round?"}
              </p>
            </div>

            {newFightState === "receiving" ? (
              <div className="flex gap-3 w-full max-w-xs">
                <button
                  onClick={async () => {
                    setNewFightState("idle");
                    await channelRef.current?.send({ type: "broadcast", event: "new_fight_declined", payload: {} });
                  }}
                  className="flex-1 py-2.5 border border-slate-300 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-100 transition-colors"
                >
                  No thanks
                </button>
                <button
                  onClick={async () => {
                    setNewFightState("idle");
                    setSessionEnded(false);
                    await channelRef.current?.send({ type: "broadcast", event: "new_fight_accepted", payload: {} });
                    await supabase.from("messages").delete().eq("room_id", roomId);
                    setMessages([]);
                  }}
                  className="flex-1 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-700 transition-colors"
                >
                  Let&apos;s go
                </button>
              </div>
            ) : (
              <div className="flex gap-3 w-full max-w-xs">
                <a
                  href="/"
                  className="flex-1 py-2.5 border border-slate-300 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-100 transition-colors text-center"
                >
                  We&apos;re good
                </a>
                <button
                  onClick={async () => {
                    if (!channelRef.current || newFightState !== "idle") return;
                    setNewFightState("requesting");
                    await channelRef.current.send({ type: "broadcast", event: "new_fight_request", payload: {} });
                  }}
                  disabled={newFightState !== "idle"}
                  className="flex-1 py-2.5 bg-slate-900 text-white rounded-xl text-sm font-bold hover:bg-slate-700 transition-colors disabled:opacity-50"
                >
                  {newFightState === "requesting" ? "Waiting..." : "Fight again"}
                </button>
              </div>
            )}
          </div>
        )}

        {botTyping && (
          <div className="flex flex-col items-center gap-1 px-4 py-3 border-b border-slate-100 bg-amber-50/40">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-amber-700">{getMediatorById(mediatorId).emoji} {getMediatorById(mediatorId).name}</span>
            </div>
            <div className="px-4 py-2 rounded-2xl bg-amber-50 border border-amber-200 text-amber-700 text-sm">
              <span className="animate-pulse">thinking...</span>
            </div>
          </div>
        )}

        <div className="flex flex-1">
          <div className="flex-1 bg-blue-50/30" />
          <div className="w-px bg-slate-200" />
          <div className="flex-1 bg-rose-50/30" />
        </div>

        <div ref={bottomRef} />
      </div>

      {/* Verdict request overlay */}
      {verdictState === "receiving" && verdictRequester && (
        <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-10">
          <div className="bg-white rounded-2xl shadow-xl px-6 py-5 max-w-sm w-full mx-4 text-center">
            <p className="text-slate-800 font-semibold mb-1">Skip to Verdict?</p>
            <p className="text-slate-500 text-sm mb-5">
              <span className="capitalize">{verdictRequester}</span> wants {getMediatorById(mediatorId).name} to deliver a final ruling now.
            </p>
            <div className="flex gap-3">
              <button
                onClick={handleVerdictDecline}
                className="flex-1 py-2 border border-slate-300 text-slate-600 rounded-xl text-sm font-medium hover:bg-slate-100 transition-colors"
              >
                Not yet
              </button>
              <button
                onClick={handleVerdictAccept}
                className="flex-1 py-2 bg-slate-800 text-white rounded-xl text-sm font-medium hover:bg-slate-700 transition-colors"
              >
                Yes, let&apos;s go
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Role picker overlay — shown when no role assigned */}
      {myRole === null && (
        <div className="absolute inset-0 bg-black/40 flex items-center justify-center z-20">
          <div className="bg-white rounded-2xl shadow-xl px-6 py-5 max-w-sm w-full mx-4 text-center">
            <p className="text-slate-800 font-semibold mb-1">Who are you?</p>
            <p className="text-slate-500 text-sm mb-5">
              {takenRoles.size > 0 ? "The other role is already taken." : "Pick your role to join the session."}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => { localStorage.setItem(`role_${roomId}`, "husband"); setMyRole("husband"); }}
                disabled={takenRoles.has("husband")}
                className="flex-1 py-2 bg-blue-100 text-blue-800 rounded-xl text-sm font-medium hover:bg-blue-200 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              >
                Husband
              </button>
              <button
                onClick={() => { localStorage.setItem(`role_${roomId}`, "wife"); setMyRole("wife"); }}
                disabled={takenRoles.has("wife")}
                className="flex-1 py-2 bg-rose-100 text-rose-800 rounded-xl text-sm font-medium hover:bg-rose-200 transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
              >
                Wife
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Input */}
      <div className="shrink-0 border-t border-slate-200 bg-white px-3 pt-2 pb-3 space-y-2">
        {sessionEnded ? (
          <div className="text-center text-xs font-semibold py-2 rounded-lg bg-slate-100 text-slate-500 uppercase tracking-widest">
            Case Closed — Scroll up to respond
          </div>
        ) : (
          <>
            <div className={`text-center text-xs font-medium py-1 rounded-lg ${
              myRole === "husband" ? "bg-blue-100 text-blue-800" : myRole === "wife" ? "bg-rose-100 text-rose-800" : "bg-slate-100 text-slate-400"
            }`}>
              {myRole ? `Speaking as ${myRole.charAt(0).toUpperCase() + myRole.slice(1)}` : "Joining..."}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={botTyping || !myRole}
                placeholder={botTyping ? `${getMediatorById(mediatorId).name} is thinking...` : `Your argument...`}
                className="flex-1 px-4 py-3 rounded-xl border border-slate-300 text-sm text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-400 bg-white disabled:opacity-50"
              />
              <button
                onClick={handleSend}
                disabled={!input.trim() || botTyping}
                className="px-4 py-3 bg-slate-800 text-white rounded-xl text-sm font-medium hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Send
              </button>
            </div>
          </>
        )}
      </div>

      {/* Ad footer */}
      <div className="shrink-0 bg-slate-50 border-t border-slate-200 px-3 pt-3 pb-[calc(env(safe-area-inset-bottom,12px)+12px)] flex flex-col items-center gap-1">
        <p className="text-[9px] uppercase tracking-widest text-slate-400">Advertisement</p>
        <div className="w-full max-w-sm h-14 rounded-lg border border-dashed border-slate-300 bg-white flex items-center justify-center">
          <span className="text-xs text-slate-400">320 × 50 ad unit</span>
        </div>
      </div>
    </div>
  );
}
