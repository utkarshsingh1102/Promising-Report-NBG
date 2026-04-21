export default function SlideLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <style>{`
        html, body { background: transparent !important; margin: 0 !important; padding: 0 !important; overflow: visible !important; height: auto !important; width: auto !important; }
        /* Hide Next.js dev-tools badge during print capture. */
        nextjs-portal, [id^="__next-dev-tools"], [data-next-badge-root] { display: none !important; }
      `}</style>
      {children}
    </>
  );
}
