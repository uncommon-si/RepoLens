'use client';

import { useState } from 'react';

/** A copy-to-clipboard box — used on the home page and public report pages. */
export default function CopyBox({ text, label }) {
  const [copied, setCopied] = useState(false);
  return (
    <div style={{ margin: '10px 0' }}>
      <pre
        className="tree"
        style={{
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
          maxHeight: 'none',
          marginBottom: 8,
        }}
      >
        {text}
      </pre>
      <button
        className="ghost"
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        }}
      >
        {copied ? 'Copied ✓' : (label ?? 'Copy')}
      </button>
    </div>
  );
}
