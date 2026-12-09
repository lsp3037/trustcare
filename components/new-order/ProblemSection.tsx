'use client';

import React from 'react';
import dynamic from 'next/dynamic';
import { Card, CardTitle, Field, Input, Select, Skeleton, Button, FileDropzone } from '@/components/ui';
import { OS_STATUS_FLOW } from '@/lib/design/status';
import { toLocalDateTimeInput } from '@/lib/utils/dates';
import { Sliders, FileText, Wand2, CalendarClock } from 'lucide-react';
import 'react-quill-new/dist/quill.snow.css';

const ReactQuill = dynamic(() => import('react-quill-new'), {
  ssr: false,
  loading: () => <Skeleton className="h-32 w-full border border-border rounded-xl" />,
});

const modules = {
  toolbar: [
    ['bold', 'italic', 'underline'],
    [{ list: 'ordered' }, { list: 'bullet' }],
    [{ align: [] }],
    ['clean'],
  ],
};

const formats = ['bold', 'italic', 'underline', 'list', 'align'];

interface ProblemSectionProps {
  status: string;
  setStatus: (status: string) => void;
  scheduledAt?: string;
  setScheduledAt?: (val: string) => void;
  scheduledAtError?: string;
  priority: string;
  setPriority: (priority: string) => void;
  technicianId: string;
  setTechnicianId: (id: string) => void;
  technicians: any[];
  deliveryPrediction: string;
  setDeliveryPrediction: (date: string) => void;
  serviceValue: string;
  setServiceValue: (val: string) => void;
  discount: string;
  setDiscount: (val: string) => void;
  reportedProblem: string;
  setReportedProblem: (val: string) => void;
  /** When true, only renders the Status/Assignment card (hides the Quill editor card) */
  hideQuill?: boolean;
  /** When true, only renders the Quill editor card (hides the Status/Assignment card) */
  quillOnly?: boolean;
  /** Formata o Problema Relatado com IA. Sem a prop, o botão não aparece. */
  onFormatProblem?: () => void;
  formattingProblem?: boolean;
  mediaFiles?: any[];
  uploadingMedia?: boolean;
  onFileUpload?: (files: FileList | File[]) => void;
  onRemoveFile?: (index: number) => void;
}

export function ProblemSection({
  status, setStatus,
  scheduledAt = '', setScheduledAt,
  scheduledAtError = '',
  priority, setPriority,
  technicianId, setTechnicianId,
  technicians,
  deliveryPrediction, setDeliveryPrediction,
  serviceValue, setServiceValue,
  discount, setDiscount,
  reportedProblem, setReportedProblem,
  hideQuill = false,
  quillOnly = false,
  onFormatProblem,
  formattingProblem = false,
  mediaFiles = [],
  uploadingMedia = false,
  onFileUpload,
  onRemoveFile,
}: ProblemSectionProps) {
  const hasProblem = reportedProblem.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').trim().length > 0;

  const applyQuickSchedule = (daysAhead: number, hours: number, minutes: number) => {
    if (!setScheduledAt) return;
    const target = new Date();
    target.setDate(target.getDate() + daysAhead);
    target.setHours(hours, minutes, 0, 0);
    setScheduledAt(toLocalDateTimeInput(target));
  };

  return (
    <div className="space-y-6">
      {/* Bloco de Status, Atribuição e Prazo */}
      {!quillOnly && (
        <Card padding="md" className="space-y-4">
          <CardTitle className="flex items-center gap-2 border-b border-border pb-2">
            <Sliders className="w-4 h-4 text-brand" aria-hidden /> Status, Atribuição e Prazo
          </CardTitle>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {OS_STATUS_FLOW.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </Select>

            <Select label="Prioridade" value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="Baixa">Baixa</option>
              <option value="Média">Média</option>
              <option value="Alta">Alta</option>
            </Select>

            {status === 'Serviço Agendado' && (
              <div className="sm:col-span-2 rounded-xl border border-status-agendado/30 bg-status-agendado/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="order-scheduled-at"
                    className="text-sm font-medium text-text flex items-center gap-2"
                  >
                    <CalendarClock className="w-4 h-4 text-status-agendado shrink-0" aria-hidden />
                    <span>
                      Data e Hora do Agendamento <span className="text-danger" aria-hidden="true">*</span>
                    </span>
                  </label>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-caption font-semibold bg-status-agendado/15 text-status-agendado border border-status-agendado/30">
                    Obrigatório
                  </span>
                </div>

                <Input
                  id="order-scheduled-at"
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt?.(e.target.value)}
                  error={scheduledAtError || undefined}
                  required
                  aria-label="Data e Hora do Agendamento"
                  className="font-mono focus:border-status-agendado focus:outline-status-agendado/40"
                />

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => applyQuickSchedule(1, 9, 0)}
                    className="px-2.5 py-1 rounded-lg text-caption font-medium bg-surface-sunken border border-border text-text-muted hover:text-text hover:border-status-agendado/50 transition-colors cursor-pointer"
                  >
                    Amanhã 09:00
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickSchedule(1, 14, 0)}
                    className="px-2.5 py-1 rounded-lg text-caption font-medium bg-surface-sunken border border-border text-text-muted hover:text-text hover:border-status-agendado/50 transition-colors cursor-pointer"
                  >
                    Amanhã 14:00
                  </button>
                  <button
                    type="button"
                    onClick={() => applyQuickSchedule(2, 10, 0)}
                    className="px-2.5 py-1 rounded-lg text-caption font-medium bg-surface-sunken border border-border text-text-muted hover:text-text hover:border-status-agendado/50 transition-colors cursor-pointer"
                  >
                    +2 dias 10:00
                  </button>
                </div>
              </div>
            )}

            <Select
              label="Técnico Responsável"
              value={technicianId}
              onChange={(e) => setTechnicianId(e.target.value)}
            >
              <option value="">Não atribuído</option>
              {technicians.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </Select>

            <Input
              label="Previsão de Entrega"
              type="date"
              value={deliveryPrediction}
              onChange={(e) => setDeliveryPrediction(e.target.value)}
              className="font-mono"
            />

            <Input
              label="Mão de Obra (R$)"
              type="number"
              step="0.01"
              min="0"
              value={serviceValue}
              onChange={(e) => setServiceValue(e.target.value)}
              className="font-mono tabular-nums"
            />

            <Input
              label="Desconto (R$)"
              type="number"
              step="0.01"
              min="0"
              value={discount}
              onChange={(e) => setDiscount(e.target.value)}
              className="font-mono tabular-nums"
            />
          </div>
        </Card>
      )}

      {/* Bloco do Problema Relatado — renderizado à parte para ter largura total */}
      {!hideQuill && (
        <Card padding="md" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
            <CardTitle className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-brand" aria-hidden /> Problema Relatado / Sintomas
            </CardTitle>
            {onFormatProblem && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                icon={<Wand2 className="w-3.5 h-3.5 text-text-subtle" />}
                onClick={onFormatProblem}
                loading={formattingProblem}
                disabled={formattingProblem || !hasProblem}
                className="text-caption h-8 px-2.5 text-text-muted hover:text-text"
              >
                {formattingProblem ? 'Formatando...' : 'Formatar'}
              </Button>
            )}
          </div>

          <Field>
            <ReactQuill
              theme="snow"
              modules={modules}
              formats={formats}
              value={reportedProblem}
              onChange={setReportedProblem}
              placeholder="Descreva o problema relatado..."
            />
          </Field>

          {onFileUpload && (
            <div className="pt-3 border-t border-glass-divider space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-caption uppercase tracking-wider text-text-muted font-semibold">
                  Fotos de Entrada / Problema
                </span>
                <span className="text-caption text-text-subtle font-mono">
                  Opcional
                </span>
              </div>
              <FileDropzone
                files={mediaFiles}
                loading={uploadingMedia}
                onFilesSelected={onFileUpload}
                onRemoveFile={onRemoveFile}
                title="Arraste fotos do problema ou clique para anexar"
                subtitle="JPG, PNG, WebP ou MP4 até 15MB"
                compact
                pickerMode="modal"
              />
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
