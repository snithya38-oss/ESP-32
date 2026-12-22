import React, { useEffect, useState } from 'react';
import { X, Eye, EyeOff, ShieldCheck, Trash2 } from 'lucide-react';
import { SensorConfig, ServerConfigStatus } from '../types/sensor';

interface ChannelSettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  config: SensorConfig;
  serverStatus: ServerConfigStatus;
  onSave: (next: SensorConfig) => void;
  onClear: () => void;
}

export const ChannelSettingsModal: React.FC<ChannelSettingsModalProps> = ({
  isOpen,
  onClose,
  config,
  serverStatus,
  onSave,
  onClear,
}) => {
  const [channelId, setChannelId] = useState(config.channelId);
  const [readApiKey, setReadApiKey] = useState(config.readApiKey);
  const [showKey, setShowKey] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setChannelId(config.channelId);
      setReadApiKey(config.readApiKey);
      setValidationError(null);
      setShowKey(false);
    }
  }, [isOpen, config.channelId, config.readApiKey]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedChannel = channelId.trim();
    const cleanedKey = readApiKey.trim();

    if (!cleanedChannel) {
      setValidationError('Please enter your numeric ThingSpeak Channel ID.');
      return;
    }
    if (!/^\d{1,12}$/.test(cleanedChannel)) {
      setValidationError('Channel ID must contain digits only (for example, 1234567).');
      return;
    }
    if (cleanedKey && !/^[A-Za-z0-9]{8,32}$/.test(cleanedKey)) {
      setValidationError('Read API Key must be 8–32 alphanumeric characters.');
      return;
    }

    setValidationError(null);
    onSave({ channelId: cleanedChannel, readApiKey: cleanedKey });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="channel-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden view-enter">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h2 id="channel-settings-title" className="text-base font-semibold text-slate-900">
              ThingSpeak Channel Settings
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Retrieve ultrasonic readings from Field 1 (read-only)
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close channel settings"
            className="p-2 -mr-2 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {serverStatus.hasEnvChannel && (
            <div className="text-xs text-blue-800 bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2.5">
              Server default configured for Channel #{serverStatus.envChannelId}. Leave custom fields cleared to use server defaults.
            </div>
          )}

          <div>
            <label htmlFor="ts-channel-id" className="block text-xs font-medium text-slate-700 mb-1.5">
              Channel ID
            </label>
            <input
              id="ts-channel-id"
              type="text"
              inputMode="numeric"
              value={channelId}
              onChange={(e) => setChannelId(e.target.value)}
              placeholder="e.g. 2468135"
              autoComplete="off"
              className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition-colors"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="ts-read-key" className="text-xs font-medium text-slate-700">
                Read API Key
              </label>
              <span className="text-[11px] text-slate-400">Optional for public channels</span>
            </div>
            <div className="relative">
              <input
                id="ts-read-key"
                type={showKey ? 'text' : 'password'}
                value={readApiKey}
                onChange={(e) => setReadApiKey(e.target.value)}
                placeholder="Enter your Read API Key"
                autoComplete="off"
                className="w-full pl-3.5 pr-10 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/15 transition-colors"
              />
              <button
                type="button"
                onClick={() => setShowKey((prev) => !prev)}
                aria-label={showKey ? 'Hide Read API Key' : 'Show Read API Key'}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
              >
                {showKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600 leading-relaxed">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
            <p>
              Only enter your <strong className="font-semibold text-slate-800">Read API Key</strong>. Never enter or expose your ThingSpeak Write API Key in this dashboard — keep the Write Key exclusively inside your ESP32 firmware.
            </p>
          </div>

          {validationError && (
            <p role="alert" className="text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {validationError}
            </p>
          )}

          <div className="pt-2 flex items-center justify-between gap-3">
            {(config.channelId || config.readApiKey) ? (
              <button
                type="button"
                onClick={() => {
                  onClear();
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 hover:text-red-700 rounded-lg hover:bg-red-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                Disconnect
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
              >
                Save &amp; Connect
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
