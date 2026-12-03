'use client';

import React, { useState } from 'react';
import { Send, X } from 'lucide-react';
import type { Hotel } from '@/types/travel';
import type { AgentResponse } from '@/lib/agent/travel-agent';
import { I18N, localizeText, translateCountry, type Lang } from '@/lib/i18n';
import type { ChatMessage, Currency } from '@/lib/travel-constants';

interface Props {
  open: boolean;
  lang: Lang;
  currency: Currency;
  selectedCountry: string;
  departureCity: string;
  dateFrom: string;
  dateTo: string;
  guests: number;
  childrenCount: number;
  nights: number;
  messages: ChatMessage[];
  chatLoading: boolean;
  formatPrice: (rub: number) => string;
  formatPriceInCurrency: (rub: number, targetCurrency: Currency) => string;
  onSendChat: (text: string) => void;
  onOpenDetails: (hotel: Hotel) => void;
  onClose: () => void;
}

function renderFormattedChatText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={i} className="font-semibold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });
}

export function createWelcomeMessage(): ChatMessage {
  return {
    id: 'welcome',
    role: 'assistant',
    text: 'Привет! Я AI-консультант AERO // ROUTE. Учитываю вылеты из Кишинёва (RMO) и подбираю отели строго по базе. Напишите запрос или нажмите на быстрый вариант:',
    followUps: [
      '🏖️ Турция до 150м · песок · топ еда',
      '⭐ Лучшие отели в Египте',
      '🤫 Где тише всего на Мальдивах?',
      '🛂 Куда без визы до €1500?',
    ],
  };
}

export type ChatAgentResultPayload = Partial<AgentResponse>;

export default function ChatWidget({
  open,
  lang,
  currency,
  nights,
  messages,
  chatLoading,
  formatPrice,
  formatPriceInCurrency,
  onSendChat,
  onOpenDetails,
  onClose,
}: Props) {
  const [chatInput, setChatInput] = useState('');
  const t = I18N[lang];

  if (!open) return null;

  return (
    <aside className="fixed bottom-14 right-2 left-2 sm:left-auto sm:bottom-5 sm:right-5 sm:w-[400px] z-40 flex h-[520px] flex-col rounded-2xl border border-[#0F1419]/15 bg-white shadow-2xl">
      <div className="flex items-center justify-between bg-[#0F1419] text-white rounded-t-2xl px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-[#007A87]" />
          <span className="text-xs font-semibold">{t.chatTitle}</span>
        </div>
        <button onClick={onClose} className="text-white/60 hover:text-white">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-xs">
        {messages.map((m) => (
          <div key={m.id} className={`space-y-2 ${m.role === 'user' ? 'text-right' : 'text-left'}`}>
            <div
              className={`inline-block max-w-[92%] whitespace-pre-line rounded-2xl px-3.5 py-2 leading-relaxed ${
                m.role === 'user' ? 'bg-[#007A87] text-white' : 'bg-[#F4F6F9] text-[#0F1419]'
              }`}
            >
              {renderFormattedChatText(m.text)}
            </div>

            {m.toolsUsed && m.toolsUsed.length > 0 && (
              <div className="flex flex-wrap gap-1 text-[10px] text-[#0F1419]/45">
                {m.toolsUsed.map((tool) => (
                  <span key={tool} className="rounded bg-[#F4F6F9] px-1.5 py-0.5 font-mono">
                    fn:{tool}
                  </span>
                ))}
              </div>
            )}

            {m.events && m.events.length > 0 && (
              <div className="space-y-1">
                {m.events.map((ev) => (
                  <div key={ev.event_id} className="rounded-xl border border-[#007A87]/25 bg-[#007A87]/5 p-2 text-left">
                    <div className="font-semibold text-[#007A87] flex items-center justify-between gap-2">
                      <span>🎵 {ev.title}</span>
                      <span className="text-[10px] shrink-0">{ev.start_date}</span>
                    </div>
                    <div className="text-[10px] text-[#0F1419]/70">
                      {ev.city} · {ev.venue_name}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {m.hotels && m.hotels.length > 0 && (
              <div className="space-y-1.5">
                {m.hotels.map((h, idx) => (
                  <div key={h.id} className="rounded-xl border border-[#0F1419]/10 bg-white p-2.5 text-left hover:border-[#007A87]/40 transition-colors">
                    <div className="flex items-center justify-between gap-2 font-semibold">
                      <button
                        type="button"
                        onClick={() => onOpenDetails(h)}
                        className="flex items-center gap-1.5 min-w-0 text-left hover:text-[#007A87] transition-colors cursor-pointer"
                      >
                        <span className="inline-flex h-4 min-w-[16px] shrink-0 items-center justify-center rounded bg-[#F4F6F9] px-1 text-[10px] font-bold text-[#0F1419]/70">
                          {idx + 1}
                        </span>
                        <span className="truncate underline decoration-[#007A87]/35 underline-offset-2">{h.name}</span>
                      </button>
                      <span className="shrink-0 text-[#D96B27]">{(h.final_score_10 ?? h.overall_score).toFixed(1)}/10</span>
                    </div>
                    <div className="text-[10px] text-[#007A87] font-medium mt-0.5">
                      {translateCountry(h.country, lang)}, {localizeText(h.city, lang)} · {h.stars}★
                    </div>
                    <div
                      className="text-[11px] text-[#0F1419]/60 mt-0.5"
                      title={
                        m.displayCurrency && m.displayCurrency !== currency
                          ? formatPrice(h.base_price_night_rub * nights)
                          : undefined
                      }
                    >
                      {t.food} {h.food_score} · {t.sea} {h.sea_distance_m}м ·{' '}
                      {m.displayCurrency
                        ? formatPriceInCurrency(h.base_price_night_rub * nights, m.displayCurrency)
                        : formatPrice(h.base_price_night_rub * nights)}{' '}
                      / {nights} {lang === 'ru' ? 'ноч.' : lang === 'ro' ? 'nopți' : 'nights'}
                    </div>
                    {h.nearest_event && (
                      <div className="text-[10px] text-[#007A87] font-medium mt-0.5">
                        🎵 {h.nearest_event.title} ({h.nearest_event_distance_km} {lang === 'en' ? 'km' : 'км'})
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenDetails(h)}
                      className="mt-1 text-[11px] font-semibold text-[#007A87] underline"
                    >
                      {t.detailsBtn}
                    </button>
                  </div>
                ))}
              </div>
            )}

            {m.followUps && m.followUps.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {m.followUps.map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={chatLoading}
                    onClick={() => onSendChat(q)}
                    className="rounded-full border border-[#007A87]/30 bg-white px-3 py-1.5 text-[11px] font-medium text-[#0F1419] hover:bg-[#007A87] hover:text-white hover:border-[#007A87] disabled:opacity-50 transition-colors"
                  >
                    {q}
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
        {chatLoading && <div className="text-xs text-[#0F1419]/50">Подбираю варианты...</div>}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!chatInput.trim() || chatLoading) return;
          onSendChat(chatInput);
          setChatInput('');
        }}
        className="flex items-center gap-2 border-t border-[#0F1419]/10 p-2.5"
      >
        <input
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          placeholder={t.chatPlaceholder}
          className="flex-1 rounded-xl bg-[#F4F6F9] px-3 py-2 text-xs outline-none focus:ring-1 focus:ring-[#007A87]"
        />
        <button
          type="submit"
          disabled={chatLoading}
          className="rounded-xl bg-[#007A87] p-2 text-white hover:bg-[#006470] disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </aside>
  );
}
