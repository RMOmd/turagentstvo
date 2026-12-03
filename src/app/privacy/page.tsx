import React from 'react';
import Link from 'next/link';

export default function PrivacyPolicyPage() {
  return (
    <main className="min-h-screen bg-[#F4F6F9] text-[#0F1419] py-10 px-4">
      <div className="mx-auto max-w-3xl rounded-3xl bg-white border border-[#0F1419]/10 p-6 sm:p-10 shadow-sm space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0F1419]/10 pb-4">
          <Link href="/" className="text-xs font-semibold text-[#007A87] hover:underline">
            ← AERO // ROUTE
          </Link>
          <span className="rounded-full bg-amber-100 border border-amber-300 px-3 py-0.5 text-[11px] font-bold text-amber-900">
            Проект документа · Требует проверки юристом (Закон РМ № 133/2011 и GDPR)
          </span>
        </div>

        <section className="space-y-2">
          <h1 className="text-2xl font-bold">Политика конфиденциальности и обработки персональных данных</h1>
          <p className="text-sm text-[#0F1419]/75">
            Настоящий документ определяет порядок обработки персональных данных пользователей сервиса AERO // ROUTE при оформлении заявок на подбор и бронирование туров с вылетом из Кишинёва (RMO).
          </p>
          <ul className="list-disc pl-5 text-sm text-[#0F1419]/80 space-y-1">
            <li><strong>Обрабатываемые данные:</strong> имя, контактный телефон или email, выбранный отель, даты и параметры поездки.</li>
            <li><strong>Цель обработки:</strong> связь с пользователем для расчёта и подтверждения туристической заявки.</li>
            <li><strong>Срок хранения:</strong> заявки обезличиваются автоматически по истечении установленного срока хранения (по умолчанию 12 месяцев).</li>
            <li><strong>Права субъекта данных:</strong> вы можете запросить доступ, исправление или удаление своих данных через контакты агентства.</li>
          </ul>
        </section>

        <section className="space-y-2 pt-4 border-t border-[#0F1419]/10">
          <h2 className="text-xl font-bold">Politica de confidențialitate (RO)</h2>
          <p className="text-xs font-semibold text-amber-800">Ciornă orientativă · Necesită verificare juridică (Legea RM nr. 133/2011 și GDPR)</p>
          <p className="text-sm text-[#0F1419]/75">
            Prezentul document descrie modul de prelucrare a datelor cu caracter personal la trimiterea cererilor de rezervare pe platforma AERO // ROUTE (plecări din Chișinău RMO): nume, telefon sau email, detalii de călătorie, exclusiv pentru contactare și confirmarea ofertei. Datele sunt anonimizate după termenul de păstrare (implicit 12 luni).
          </p>
        </section>

        <section className="space-y-2 pt-4 border-t border-[#0F1419]/10">
          <h2 className="text-xl font-bold">Privacy Policy (EN)</h2>
          <p className="text-xs font-semibold text-amber-800">Draft template · Requires legal review (Moldova Law No. 133/2011 &amp; GDPR)</p>
          <p className="text-sm text-[#0F1419]/75">
            This policy explains how AERO // ROUTE processes personal data submitted in tour booking requests (name, phone or email, hotel and travel dates) strictly to contact you and prepare a tour quote. Personal contact fields are anonymized after the configured retention period (12 months by default).
          </p>
        </section>
      </div>
    </main>
  );
}
