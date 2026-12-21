import PlanCatalog from "@/components/public/PlanCatalog";

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const hindi = (await searchParams).lang === "hi";
  return (
    <section
      lang={hindi ? "hi" : "en"}
      className="mx-auto max-w-7xl px-4 py-12 text-center"
    >
      <h1 className="mb-6 text-3xl font-bold text-[#800020]">
        {hindi ? "प्लान की तुलना करें" : "Compare NimantranAI plans"}
      </h1>
      <PlanCatalog hindi={hindi} compare />
    </section>
  );
}
