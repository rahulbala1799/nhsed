import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <h1 className="text-xl font-semibold">That page is not on the rota</h1>
      <Link href="/rota" className="mt-4 inline-block text-sm text-nhs">
        Back to this week
      </Link>
    </main>
  );
}
