"use client";

import { useEffect, useState } from "react";

export default function CopyInviteLink({ token }: { token: string }) {
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setLink(`${window.location.origin}/join/${token}`);
  }, [token]);

  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="flex gap-2">
      <input
        readOnly
        value={link}
        onFocus={(e) => e.currentTarget.select()}
        className="flex-1 rounded-lg border px-3 py-2 text-sm"
      />
      <button
        type="button"
        onClick={copy}
        className="rounded-lg border px-3 py-2 text-sm"
      >
        {copied ? "Copié ✓" : "Copier"}
      </button>
    </div>
  );
}
