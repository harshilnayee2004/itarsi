"use client";

import React, { useState, useMemo } from "react";
import JSZip from "jszip";
import { Attempt } from "@/types";
import { X, Download, Loader2, Calendar } from "lucide-react";
import { generateAttemptPdfDoc } from "@/lib/pdfGenerator";

interface DownloadZipModalProps {
  isOpen: boolean;
  onClose: () => void;
  attempts: Attempt[];
  totalAttempts?: number;
}

export default function DownloadZipModal({
  isOpen,
  onClose,
  attempts,
  totalAttempts,
}: DownloadZipModalProps) {
  const [selectedMonth, setSelectedMonth] = useState<string>("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [allAttempts, setAllAttempts] = useState<Attempt[]>(attempts);
  const [loadingList, setLoadingList] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchFullList = React.useCallback(async () => {
    setLoadingList(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/attempts", {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(errBody.error || `HTTP ${res.status}`);
      }
      const data: Attempt[] = await res.json();
      setAllAttempts(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setLoadError(err?.message || "Failed to load full attempt records.");
    } finally {
      setLoadingList(false);
    }
  }, []);

  React.useEffect(() => {
    if (!isOpen) return;
    const needsFull =
      attempts.some((a) => !a.raw_data) ||
      (typeof totalAttempts === "number" && attempts.length < totalAttempts);
    if (needsFull) {
      fetchFullList();
    } else {
      setAllAttempts(attempts);
      setLoadError(null);
      setLoadingList(false);
    }
  }, [isOpen, attempts, totalAttempts, fetchFullList]);

  // Group attempts by Month-Year (e.g., "Oct 2026")
  const groupedAttempts = useMemo(() => {
    const groups: Record<string, Attempt[]> = {};
    allAttempts.forEach((attempt) => {
      if (!attempt.started_at) return;
      
      const date = new Date(attempt.started_at);
      if (isNaN(date.getTime())) return;
      
      const monthYear = date.toLocaleString('default', { month: 'short', year: 'numeric' });
      if (!groups[monthYear]) {
        groups[monthYear] = [];
      }
      groups[monthYear].push(attempt);
    });
    return groups;
  }, [attempts]);

  const monthOptions = Object.keys(groupedAttempts).sort((a, b) => {
    return new Date(b).getTime() - new Date(a).getTime();
  });

  // Pre-select latest month when opened
  React.useEffect(() => {
    if (isOpen && monthOptions.length > 0 && !selectedMonth) {
      setSelectedMonth(monthOptions[0]);
    } else if (!isOpen) {
      // Reset state on close
      setIsGenerating(false);
      setProgress(0);
    }
  }, [isOpen, monthOptions, selectedMonth]);

  const handleDownload = async () => {
    if (!selectedMonth || !groupedAttempts[selectedMonth]) return;

    setIsGenerating(true);
    setProgress(0);
    
    try {
      const zip = new JSZip();
      const folderName = `Itarsi_VR_Reports_${selectedMonth.replace(' ', '_')}`;
      const folder = zip.folder(folderName);
      
      const attemptsToDownload = groupedAttempts[selectedMonth];
      const total = attemptsToDownload.length;

      for (let i = 0; i < total; i++) {
        const attempt = attemptsToDownload[i];
        
        // Generate PDF
        const doc = generateAttemptPdfDoc(attempt);
        const pdfArrayBuffer = doc.output('arraybuffer');
        
        // Proper naming
        const crewId = attempt.user_email?.split('@')[0] || 'Unknown';
        const result = attempt.assessment_result || attempt.result || 'Unknown';
        const dateStr = attempt.started_at 
          ? new Date(attempt.started_at).toISOString().split('T')[0] 
          : 'UnknownDate';
          
        const fileName = `Attempt_${attempt.id}_Mod${attempt.module_id}_${crewId}_${result}_${dateStr}.pdf`;
        
        // Add to zip
        folder?.file(fileName, pdfArrayBuffer);
        
        setProgress(Math.round(((i + 1) / total) * 100));
        
        // Give UI time to update
        await new Promise(resolve => setTimeout(resolve, 10));
      }

      // Generate the ZIP file
      const zipBlob = await zip.generateAsync({ type: "blob" });
      
      // Trigger download
      const url = window.URL.createObjectURL(zipBlob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${folderName}.zip`;
      document.body.appendChild(link);
      link.click();
      
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
      
      onClose();
    } catch (error) {
      console.error("Error generating ZIP:", error);
      alert("An error occurred while generating the ZIP file.");
    } finally {
      setIsGenerating(false);
      setProgress(0);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm transition-opacity"
        onClick={() => !isGenerating && onClose()}
      />

      <div className="relative w-full max-w-sm bg-white rounded-2xl shadow-xl overflow-hidden z-10 flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600">
              <Download size={16} />
            </div>
            <div>
              <h3 className="font-bold text-slate-900 text-sm">
                Download ZIP Reports
              </h3>
              <p className="text-[11px] text-slate-500 font-medium">
                Export month-wise attempts
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isGenerating}
            className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 space-y-4">
          {loadingList ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
              <Loader2 size={15} className="animate-spin text-emerald-600" />
              <span>Loading attempt records for ZIP archive...</span>
            </div>
          ) : loadError ? (
            <div className="text-center py-6 space-y-2.5">
              <p className="text-rose-600 text-xs">{loadError}</p>
              <button
                type="button"
                onClick={fetchFullList}
                className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-semibold"
              >
                Retry
              </button>
            </div>
          ) : monthOptions.length === 0 ? (
            <div className="text-center py-6">
              <p className="text-slate-500 text-xs">No attempt data available to download.</p>
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Calendar size={14} className="text-slate-500" />
                  Select Month
                </label>
                <select
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  disabled={isGenerating}
                  className="w-full px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-slate-900 text-xs focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-colors disabled:opacity-60"
                >
                  <option value="" disabled>Select a month</option>
                  {monthOptions.map((month) => (
                    <option key={month} value={month}>
                      {month} ({groupedAttempts[month].length} attempts)
                    </option>
                  ))}
                </select>
              </div>

              {isGenerating && (
                <div className="space-y-2 mt-4 bg-slate-50 p-3 rounded-lg border border-slate-100">
                  <div className="flex items-center justify-between text-xs font-medium text-slate-600">
                    <span>Generating PDFs...</span>
                    <span>{progress}%</span>
                  </div>
                  <div className="w-full bg-slate-200 rounded-full h-1.5 overflow-hidden">
                    <div 
                      className="bg-emerald-500 h-1.5 rounded-full transition-all duration-300"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                </div>
              )}

              <div className="pt-4 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={isGenerating}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  disabled={!selectedMonth || isGenerating}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Processing...</span>
                    </>
                  ) : (
                    <>
                      <Download size={14} />
                      <span>Download ZIP</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
