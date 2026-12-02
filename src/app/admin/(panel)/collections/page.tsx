import { Layers, Sparkles } from 'lucide-react';
import Link from 'next/link';

export default function AdminCollectionsPage() {
  return (
    <div className="rounded-3xl bg-white border border-[#0F1419]/10 p-8 sm:p-12 text-center shadow-sm space-y-4">
      <div className="mx-auto inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#007A87]/10 text-[#007A87]">
        <Layers className="h-7 w-7" />
      </div>
      <h1 className="text-xl font-bold text-[#0F1419]">Подборки</h1>
      <p className="mx-auto max-w-md text-sm text-[#0F1419]/65 leading-relaxed">
        Раздел в разработке — скоро здесь появятся кураторские подборки отелей и готовые витрины туров с вылетом из Кишинёва (RMO).
      </p>
      <div className="pt-2">
        <Link
          href="/admin/stories"
          className="inline-flex items-center gap-2 rounded-full bg-[#0F1419] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#007A87] transition-colors"
        >
          <Sparkles className="h-3.5 w-3.5 text-[#D96B27]" />
          Перейти в управление Stories
        </Link>
      </div>
    </div>
  );
}
