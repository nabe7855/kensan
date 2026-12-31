"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Send } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useAppData } from "@/components/providers/AppDataProvider";
import { useSync } from "@/components/providers/SyncProvider";
import { Button } from "@/components/ui/button";
import { linkParts, MAX_MESSAGE_CHARS, splitSources, STARTERS } from "@/lib/ai/coach";
import type { MemoryCandidate } from "@/lib/ai/memory";
import type { RecordProposal } from "@/lib/ai/proposals";
import { useMemoryCandidates } from "@/lib/queries/memories";
import { messagesKey, useAiMessages, type AiMessage } from "@/lib/queries/ai";
import { CandidateCard } from "@/components/memory/CandidateCard";
import { useMemoryActions } from "@/components/memory/useMemoryActions";
import { ProposalCard } from "./ProposalCard";
import { useMissingProfile } from "./useMissingProfile";
import { useProposalActions, useProposals } from "./useProposals";

type Answer = {
  messages: AiMessage[];
  candidates: MemoryCandidate[];
  proposals: RecordProposal[];
};

async function ask(message: string): Promise<Answer> {
  const res = await fetch("/api/ai/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message }),
  });
  const json = (await res.json().catch(() => null)) as {
    messages?: AiMessage[];
    candidates?: MemoryCandidate[];
    proposals?: RecordProposal[];
    error?: string;
  } | null;
  if (!res.ok || !json?.messages) throw new Error(json?.error ?? "うまく答えられませんでした");
  return {
    messages: json.messages,
    candidates: json.candidates ?? [],
    proposals: json.proposals ?? [],
  };
}

/** Chat with the AI coach, which looks up the records each question needs on the server. */
export function CoachScreen() {
  const { aiEnabled, userId } = useAppData();
  const { write, pending: unsent, retry } = useSync();
  const queryClient = useQueryClient();
  const messages = useAiMessages();
  const missingProfile = useMissingProfile();
  const candidates = useMemoryCandidates();
  const { save, addCandidates, dropCandidate } = useMemoryActions();
  const proposals = useProposals();
  const { add: addProposals, drop: dropProposal } = useProposalActions();
  const [text, setText] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);

  const list = messages.data ?? [];
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [list.length, pending, candidates.length, proposals.length]);

  async function send(message: string) {
    const m = message.trim();
    if (!m || pending) return;
    if (!navigator.onLine) return setError("相談には通信が必要です");
    setError(null);
    setPending(m);
    setText("");
    try {
      // The coach reads saved records, so send anything still on this device first.
      if (unsent > 0) await retry();
      const added = await ask(m);
      queryClient.setQueryData<AiMessage[]>(messagesKey, (l = []) => [...l, ...added.messages]);
      addCandidates(added.candidates);
      addProposals(added.proposals);
    } catch (e) {
      setText(m);
      setError(e instanceof Error ? e.message : "うまく答えられませんでした");
    } finally {
      setPending(null);
    }
  }

  async function clear() {
    if (!confirm("これまでの会話を消します。コーチの記憶は残ります。よろしいですか？")) return;
    queryClient.setQueryData<AiMessage[]>(messagesKey, []);
    await write({ table: "ai_messages", kind: "delete", match: { user_id: userId } });
  }

  if (!aiEnabled) {
    return (
      <div className="flex flex-col gap-4">
        <h1 className="text-xl font-bold">AI コーチ</h1>
        <div className="surface flex flex-col gap-3 px-4 py-4">
          <p className="text-sm">AI 機能がオフになっています。</p>
          <Button asChild variant="secondary">
            <Link href="/settings">設定でオンにする</Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">AI コーチ</h1>
        <div className="flex">
          <Button asChild variant="ghost">
            <Link href="/coach/memory">記憶</Link>
          </Button>
          {list.length > 0 && (
            <Button variant="ghost" onClick={() => void clear()}>
              会話を消す
            </Button>
          )}
        </div>
      </div>
      <p className="text-muted text-xs leading-relaxed">
        質問に必要な記録（トレ・食事・体調・目標・大会）を調べて答えます。「今朝
        72.3kg、記録して」のように頼むと、体重・コンディション・食事・終えたトレーニング・栄養目標・大会の確認カードを出します。AI
        の回答です。体調や痛みの不安は専門家に相談してください。
      </p>
      {missingProfile && (
        <Link
          href="/settings"
          className="text-muted flex min-h-12 items-center text-xs underline underline-offset-4"
        >
          設定で身長と生まれ年を入れると、基礎代謝の目安も踏まえて答えます
        </Link>
      )}

      {unsent > 0 && (
        <p className="text-muted text-xs">
          未送信の記録が <span className="num">{unsent}</span>{" "}
          件あります。送信できるまで、その分は回答に入りません
        </p>
      )}

      {messages.isError && <p className="text-warn text-sm">会話を読み込めませんでした</p>}

      <div className="flex flex-col gap-3">
        {list.map((m) => (
          <Bubble key={m.id} role={m.role} content={m.content} />
        ))}
        {pending && (
          <>
            <Bubble role="user" content={pending} />
            <p className="text-muted px-1 text-sm">記録を調べています…</p>
          </>
        )}
        {list.length === 0 && !pending && (
          <div className="flex flex-col gap-2">
            <p className="text-muted text-xs">たとえば</p>
            {STARTERS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void send(s)}
                className="surface min-h-12 px-4 py-3 text-left text-sm active:opacity-90 disabled:opacity-50"
              >
                {s}
              </button>
            ))}
          </div>
        )}
        {/* Kept on screen while the next answer is awaited, so edits made on a card are not lost. */}
        {proposals.map((p) => (
          <ProposalCard key={p.id} proposal={p} onClose={() => dropProposal(p.id)} />
        ))}
        {!pending &&
          candidates.map((c) => (
            <CandidateCard
              key={c.id}
              candidate={c}
              onDrop={() => dropCandidate(c.id)}
              onSave={(m) => {
                dropCandidate(c.id);
                void save(m);
              }}
            />
          ))}
        <div ref={end} />
      </div>

      {error && <p className="text-warn text-sm">{error}</p>}

      <form
        className="bg-bg sticky bottom-[calc(4rem+env(safe-area-inset-bottom)+0.5rem)] flex items-end gap-2 pt-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send(text);
        }}
      >
        <textarea
          rows={2}
          maxLength={MAX_MESSAGE_CHARS}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="相談したいことを書く"
          aria-label="相談の内容"
          className="border-border bg-card text-fg placeholder:text-ghost focus:border-accent min-h-12 flex-1 resize-none rounded-md border px-3 py-3 text-sm focus:outline-none"
        />
        <Button
          type="submit"
          size="icon"
          aria-label="送る"
          disabled={!!pending || !text.trim()}
          className="shrink-0"
        >
          <Send aria-hidden className="size-5" />
        </Button>
      </form>
    </div>
  );
}

function Bubble({ role, content }: { role: "user" | "assistant"; content: string }) {
  if (role === "user") {
    return (
      <div className="bg-card border-border max-w-[88%] self-end rounded-lg border px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap">
        {content}
      </div>
    );
  }
  const { text, sources } = splitSources(content);
  return (
    <div className="surface flex max-w-[88%] flex-col gap-2 self-start rounded-lg px-4 py-3">
      <p className="text-sm leading-relaxed whitespace-pre-wrap">
        {linkParts(text).map((p, i) =>
          p.href ? (
            <Link
              key={i}
              href={p.href}
              className="text-accent -my-2 inline-block py-2 underline underline-offset-4"
            >
              {p.text}
            </Link>
          ) : (
            p.text
          ),
        )}
      </p>
      {sources && (
        <p className="border-border text-ghost border-t pt-2 text-xs leading-relaxed">
          参照した記録：{sources}
        </p>
      )}
    </div>
  );
}
