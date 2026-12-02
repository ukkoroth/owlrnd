"use client";

import { useState, useTransition } from "react";
import { unlockPiece } from "@/app/_actions/missingPiece";
import { BulbIcon } from "@/components/icons";

/**
 * The parent's view of an open missing piece (owner, 2026-12-02): what was found, and while the next exam waits for
 * the lesson's check, a button to open it now.
 */
export function ParentPieceNote({
  piece,
  studentName,
  path,
}: {
  piece: { id: string; topicName: string; mistake: string; idea: string; waiting: boolean; passedAt: Date | null; unlockedAt: Date | null };
  studentName: string;
  path: string;
}) {
  const [pending, start] = useTransition();
  const [opened, setOpened] = useState(false);
  const waiting = piece.waiting && !opened;
  return (
    <section className="mb-6 border-l-[3px] border-note-line bg-note-fill px-4 py-3.5" aria-labelledby="piece-h">
      <h2 id="piece-h" className="flex items-center gap-2 text-base">
        <span className="text-piece">
          <BulbIcon size={18} />
        </span>
        A missing piece in {piece.topicName}
      </h2>
      <p className="mt-1.5 text-[15px] leading-snug">
        <strong>The mistake:</strong> {piece.mistake}
        <br />
        <strong>The right idea:</strong> {piece.idea}
      </p>
      <p className="mt-1.5 text-sm text-ink-muted">
        {piece.passedAt
          ? `${studentName} got all four check questions right. The next exam is open.`
          : opened || piece.unlockedAt
            ? "You opened the next exam without the check."
            : waiting
              ? `The next exam opens once ${studentName} gets the lesson's four check questions right.`
              : "The lesson is being written."}
      </p>
      {waiting && (
        <button
          type="button"
          className="btn-outline mt-3 min-h-touch px-4"
          disabled={pending}
          onClick={() =>
            start(async () => {
              if (await unlockPiece(piece.id, path)) setOpened(true);
            })
          }
        >
          Open the next exam now
        </button>
      )}
    </section>
  );
}
