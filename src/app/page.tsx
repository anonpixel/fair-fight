"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { MEDIATORS, type MediatorId } from "@/lib/mediators";

function generateRoomCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

function GavelIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-8 h-8 fill-white opacity-90" xmlns="http://www.w3.org/2000/svg">
      <path d="M9.5 3.5L5 8l1.5 1.5 1-1L10 11l-5.5 5.5a2 2 0 002.8 2.8L13 13.8l2.5 2.5-1 1L16 18.8l4.5-4.5-1.5-1.5-1 1-7-7 1-1L10.5 4.3 9.5 3.5z" />
      <rect x="2" y="19" width="10" height="2" rx="1" />
    </svg>
  );
}

function FairFightLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 88 56" className={className} xmlns="http://www.w3.org/2000/svg" aria-label="Fair Fight">
      {/* Left speech bubble — blue (husband) */}
      <rect x="1" y="1" width="52" height="38" rx="10" fill="#3b82f6" />
      {/* Tail pointing down-left */}
      <path d="M10,39 L24,39 L8,53 Z" fill="#3b82f6" />

      {/* Right speech bubble — rose (wife), overlaps left */}
      <rect x="35" y="1" width="52" height="38" rx="10" fill="#f43f5e" />
      {/* Tail pointing down-right */}
      <path d="M64,39 L78,39 L80,53 Z" fill="#f43f5e" />

      {/* Three dots inside left bubble */}
      <circle cx="18" cy="20" r="3.5" fill="white" opacity="0.7" />
      <circle cx="29" cy="20" r="3.5" fill="white" opacity="0.7" />
      <circle cx="40" cy="20" r="3.5" fill="white" opacity="0.7" />

      {/* Three dots inside right bubble */}
      <circle cx="48" cy="20" r="3.5" fill="white" opacity="0.7" />
      <circle cx="59" cy="20" r="3.5" fill="white" opacity="0.7" />
      <circle cx="70" cy="20" r="3.5" fill="white" opacity="0.7" />
    </svg>
  );
}

const steps = [
  {
    emoji: "⚡",
    title: "Start a fight",
    desc: "One person kicks things off and sends the link to their partner.",
  },
  {
    emoji: "💬",
    title: "Both sides speak",
    desc: "Each person makes their case. No interruptions. No talking over each other.",
  },
  {
    emoji: "⚖️",
    title: "Your mediator decides",
    desc: "They listen, ask hard questions, fact-check, and deliver a verdict. Someone's wrong. Find out who.",
  },
];

const callouts = [
  { label: "Husband", color: "bg-blue-100 text-blue-800", quote: "She said I could buy it. I have witnesses." },
  { label: "Wife", color: "bg-rose-100 text-rose-800", quote: "Those witnesses are your Xbox friends." },
  { label: "Snoop Dogg 🎤", color: "bg-amber-100 text-amber-800", quote: "Cuz, 'my guys on Xbox' ain't a legal defense. On the real." },
];

export default function Home() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [selectedMediator, setSelectedMediator] = useState<MediatorId>("drphil");
  const [phone, setPhone] = useState("");
  const [smsStatus, setSmsStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [smsError, setSmsError] = useState("");

  async function handleSmsInvite() {
    if (!phone.trim()) return;
    setSmsStatus("sending");
    setSmsError("");

    const lastRoom = localStorage.getItem("last_room");
    const code = lastRoom || generateRoomCode();
    if (!lastRoom) {
      localStorage.setItem("last_room", code);
      localStorage.setItem(`mediator_${code}`, selectedMediator);
    }

    const res = await fetch("/api/invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone: phone.trim(), roomId: code, role: "wife", mediator: selectedMediator }),
    });

    if (res.ok) {
      setSmsStatus("sent");
      router.push(`/room/${code}`);
    } else {
      const data = await res.json();
      setSmsError(data.error || "Failed to send SMS");
      setSmsStatus("error");
    }
  }

  async function handleStart() {
    const lastRoom = localStorage.getItem("last_room");
    if (lastRoom) {
      await supabase.from("messages").delete().eq("room_id", lastRoom);
      localStorage.removeItem(`role_${lastRoom}`);
    }
    const code = generateRoomCode();
    localStorage.setItem("last_room", code);
    localStorage.setItem(`mediator_${code}`, selectedMediator);
    router.push(`/room/${code}?mediator=${selectedMediator}`);
  }

  function handleJoin() {
    const code = joinCode.trim().toUpperCase();
    if (code.length < 4) {
      setError("Please enter a valid room code.");
      return;
    }
    router.push(`/room/${code}`);
  }

  return (
    <div className="min-h-[100dvh] flex flex-col bg-white overflow-y-auto">

      {/* Hero */}
      <section className="relative overflow-hidden bg-slate-900 text-white">
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute -top-24 -left-24 w-96 h-96 bg-blue-600 opacity-20 rounded-full blur-3xl" />
          <div className="absolute -bottom-24 -right-24 w-96 h-96 bg-rose-500 opacity-20 rounded-full blur-3xl" />
        </div>

        <div className="relative max-w-3xl mx-auto px-4 sm:px-6 pt-10 sm:pt-16 pb-16 sm:pb-24 text-center">
          <FairFightLogo className="w-36 sm:w-[252px] h-auto mx-auto mb-4 sm:mb-6 drop-shadow-lg" />

          <h1 className="text-4xl sm:text-7xl font-black tracking-tight mb-4 sm:mb-6 leading-none">
            Stop arguing.<br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-rose-400">
              Start winning.
            </span>
          </h1>

          <div className="inline-flex items-center gap-2 bg-white/10 border border-white/20 rounded-full px-3 py-1.5 text-xs sm:text-sm mb-6 sm:mb-8">
            <svg viewBox="0 0 24 24" className="w-4 h-4 sm:w-5 sm:h-5 fill-white opacity-90" xmlns="http://www.w3.org/2000/svg">
              <path d="M9.5 3.5L5 8l1.5 1.5 1-1L10 11l-5.5 5.5a2 2 0 002.8 2.8L13 13.8l2.5 2.5-1 1L16 18.8l4.5-4.5-1.5-1.5-1 1-7-7 1-1L10.5 4.3 9.5 3.5z" />
              <rect x="2" y="19" width="10" height="2" rx="1" />
            </svg>
            <span className="font-medium tracking-wide">AI-powered couple&apos;s court</span>
          </div>

          <p className="text-slate-300 text-base sm:text-xl max-w-xl mx-auto mb-8 sm:mb-12">
            Fair Fight gives every argument a referee. Both sides speak. Your mediator listens, digs for the truth, and delivers a verdict. Someone gets told they&apos;re wrong — and it&apos;s not always who you think.
          </p>

          {/* Mediator picker */}
          <div className="mb-8 sm:mb-10">
            <p className="text-xs text-slate-400 uppercase tracking-widest mb-3 sm:mb-4">Choose your mediator</p>
            <div className="flex flex-wrap justify-center gap-2 sm:gap-3">
              {MEDIATORS.map((m) => (
                <button
                  key={m.id}
                  onClick={() => setSelectedMediator(m.id)}
                  className={`flex flex-col items-center gap-1 px-3 sm:px-4 py-2 sm:py-3 rounded-2xl border transition-all ${
                    selectedMediator === m.id
                      ? "border-white bg-white/15 text-white"
                      : "border-white/20 bg-white/5 text-slate-400 hover:border-white/40 hover:text-slate-200"
                  }`}
                >
                  <span className="text-xl sm:text-2xl">{m.emoji}</span>
                  <span className="text-[11px] sm:text-xs font-semibold whitespace-nowrap">{m.name}</span>
                  <span className="hidden sm:block text-[10px] text-slate-500 whitespace-nowrap">{m.tagline}</span>
                </button>
              ))}
            </div>
          </div>

          {/* CTA */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 max-w-md mx-auto">
            <button
              onClick={handleStart}
              className="w-full sm:w-auto px-8 py-4 bg-white text-slate-900 rounded-2xl font-bold text-lg hover:bg-slate-100 transition-colors shadow-lg"
            >
              Start a Fight
            </button>

            {!joining ? (
              <button
                onClick={() => setJoining(true)}
                className="w-full sm:w-auto px-8 py-4 border border-white/30 text-white rounded-2xl font-bold text-lg hover:bg-white/10 transition-colors"
              >
                Join with a Code
              </button>
            ) : (
              <div className="w-full sm:w-auto flex flex-col gap-2">
                <input
                  type="text"
                  value={joinCode}
                  onChange={(e) => { setJoinCode(e.target.value.toUpperCase()); setError(""); }}
                  onKeyDown={(e) => e.key === "Enter" && handleJoin()}
                  placeholder="Room code"
                  maxLength={6}
                  autoFocus
                  className="px-5 py-4 rounded-2xl text-slate-900 text-center text-lg font-mono tracking-widest focus:outline-none focus:ring-2 focus:ring-white bg-white"
                />
                {error && <p className="text-sm text-red-400">{error}</p>}
                <div className="flex gap-2">
                  <button
                    onClick={() => { setJoining(false); setJoinCode(""); setError(""); }}
                    className="flex-1 py-2.5 border border-white/30 text-white rounded-xl text-sm font-medium hover:bg-white/10 transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleJoin}
                    className="flex-1 py-2.5 bg-white text-slate-900 rounded-xl text-sm font-bold hover:bg-slate-100 transition-colors"
                  >
                    Join
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* SMS invite */}
          <div className="mt-8 max-w-sm mx-auto">
            <div className="relative flex items-center gap-2 mb-3">
              <div className="flex-1 h-px bg-white/10" />
              <span className="text-xs text-slate-500">or challenge someone by text</span>
              <div className="flex-1 h-px bg-white/10" />
            </div>
            <div className="flex gap-2">
              <input
                type="tel"
                value={phone}
                onChange={(e) => { setPhone(e.target.value); setSmsStatus("idle"); setSmsError(""); }}
                onKeyDown={(e) => e.key === "Enter" && handleSmsInvite()}
                placeholder="+1 (555) 000-0000"
                className="flex-1 px-4 py-3 rounded-xl bg-white/10 border border-white/20 text-white placeholder-slate-500 text-sm focus:outline-none focus:ring-2 focus:ring-white/30"
              />
              <button
                onClick={handleSmsInvite}
                disabled={!phone.trim() || smsStatus === "sending"}
                className="px-4 py-3 bg-white text-slate-900 rounded-xl text-sm font-bold hover:bg-slate-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {smsStatus === "sending" ? "Sending..." : "Send"}
              </button>
            </div>
            {smsStatus === "error" && <p className="text-red-400 text-xs mt-2">{smsError}</p>}
          </div>

        </div>
      </section>

      {/* Example exchange */}
      <section className="bg-slate-50 border-b border-slate-200 py-14 px-6">
        <p className="text-center text-xs font-semibold text-slate-400 uppercase tracking-widest mb-8">Real fights. Real verdicts.</p>
        <div className="max-w-lg mx-auto flex flex-col gap-3">
          {callouts.map((c) => (
            <div key={c.label} className="flex items-start gap-3">
              <span className={`shrink-0 text-xs font-bold px-2.5 py-1 rounded-full ${c.color}`}>{c.label}</span>
              <p className="text-slate-700 text-sm leading-relaxed pt-0.5 italic">&ldquo;{c.quote}&rdquo;</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section className="py-20 px-6">
        <div className="max-w-3xl mx-auto">
          <h2 className="text-3xl font-black text-slate-900 text-center mb-3">How it works</h2>
          <p className="text-slate-500 text-center mb-14">Three steps. One winner. Zero excuses.</p>

          <div className="grid sm:grid-cols-3 gap-8">
            {steps.map((step, i) => (
              <div key={i} className="text-center">
                <div className="text-4xl mb-4">{step.emoji}</div>
                <h3 className="font-bold text-slate-900 mb-2">{step.title}</h3>
                <p className="text-slate-500 text-sm leading-relaxed">{step.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom CTA */}
      <section className="bg-slate-900 text-white py-14 sm:py-20 px-6 text-center">
        <h2 className="text-3xl sm:text-4xl font-black mb-4">Ready to settle it?</h2>
        <p className="text-slate-400 mb-8 sm:mb-10 text-base sm:text-lg">No lawyers. No couples therapy. Just the truth.</p>
        <button
          onClick={handleStart}
          className="px-10 py-4 bg-white text-slate-900 rounded-2xl font-bold text-lg hover:bg-slate-100 transition-colors shadow-lg"
        >
          Start a Fight
        </button>
      </section>

      {/* Footer */}
      <footer className="py-6 text-center text-xs text-slate-400 bg-white border-t border-slate-100">
        Fair Fight — Because someone has to be right.
      </footer>

    </div>
  );
}
