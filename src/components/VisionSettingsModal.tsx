import { useEffect, useState } from 'react'
import { KeyRound, ShieldCheck, X } from 'lucide-react'
import {
  DEFAULT_VISION_CONFIG,
  VISION_PROVIDER_PRESETS,
} from '../engine/imageRecognizer'
import type { VisionApiConfig } from '../types/cookbook'

interface VisionSettingsModalProps {
  open: boolean
  config: VisionApiConfig
  onClose: () => void
  onSave: (next: VisionApiConfig) => void
}

export function VisionSettingsModal({
  open,
  config,
  onClose,
  onSave,
}: VisionSettingsModalProps) {
  const [draft, setDraft] = useState<VisionApiConfig>(config)

  useEffect(() => {
    if (open) setDraft(config)
  }, [open, config])

  useEffect(() => {
    if (!open) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="vision-settings-title"
    >
      <div
        className="w-full max-w-lg rounded-[12px] p-5 space-y-4"
        style={{
          backgroundColor: 'var(--bg-surface)',
          border: '2px solid var(--border-strong)',
          boxShadow: 'var(--shadow-floating)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <KeyRound
              className="h-4 w-4"
              style={{ color: 'var(--accent-ember)' }}
              aria-hidden="true"
            />
            <h2 id="vision-settings-title" className="font-display text-lg font-bold">
              AI 视觉识图接口设置（可选）
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭设置"
            className="rounded-[6px] p-1 cursor-pointer"
            style={{ color: 'var(--ink-secondary)' }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
          未配置时默认使用「本地离线官图匹配」识图；如希望精准识别整屏截图、带皮肤图标与复杂堆叠数字，可填入任意兼容 OpenAI Vision 的接口。
        </p>

        {/* 快捷服务商预设 */}
        <div className="space-y-1.5">
          <span className="text-xs font-semibold" style={{ color: 'var(--ink-secondary)' }}>
            常用接口模板：
          </span>
          <div className="flex flex-wrap gap-1.5">
            {VISION_PROVIDER_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    baseUrl: preset.baseUrl,
                    model: preset.model,
                    enabled: true,
                  }))
                }
                className="rounded-[6px] px-2.5 py-1 text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>

        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            onSave({
              ...draft,
              enabled: Boolean(draft.enabled && draft.apiKey.trim()),
            })
            onClose()
          }}
        >
          <div>
            <label
              htmlFor="vision-base-url"
              className="block text-xs font-semibold mb-1"
            >
              接口地址 (Base URL)
            </label>
            <input
              id="vision-base-url"
              type="url"
              value={draft.baseUrl}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, baseUrl: e.target.value }))
              }
              spellCheck={false}
              placeholder="https://api.siliconflow.cn/v1…"
              className="w-full rounded-[7px] px-3 py-2 text-xs"
              style={{
                backgroundColor: 'var(--bg-inset)',
                border: '1px solid var(--border-strong)',
              }}
            />
          </div>

          <div>
            <label
              htmlFor="vision-model"
              className="block text-xs font-semibold mb-1"
            >
              多模态模型名称
            </label>
            <input
              id="vision-model"
              type="text"
              value={draft.model}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, model: e.target.value }))
              }
              spellCheck={false}
              placeholder="Qwen/Qwen2.5-VL-72B-Instruct…"
              className="w-full rounded-[7px] px-3 py-2 text-xs"
              style={{
                backgroundColor: 'var(--bg-inset)',
                border: '1px solid var(--border-strong)',
              }}
            />
          </div>

          <div>
            <label
              htmlFor="vision-api-key"
              className="block text-xs font-semibold mb-1"
            >
              API Key
            </label>
            <input
              id="vision-api-key"
              type="password"
              value={draft.apiKey}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  apiKey: e.target.value,
                  enabled: Boolean(e.target.value.trim()),
                }))
              }
              autoComplete="off"
              spellCheck={false}
              placeholder="sk-…"
              className="w-full rounded-[7px] px-3 py-2 text-xs"
              style={{
                backgroundColor: 'var(--bg-inset)',
                border: '1px solid var(--border-strong)',
              }}
            />
          </div>

          <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
            <input
              type="checkbox"
              checked={draft.enabled}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, enabled: e.target.checked }))
              }
              className="h-3.5 w-3.5 accent-[var(--accent-ember)]"
            />
            <span>粘贴图片时优先使用 AI 视觉识图</span>
          </label>

          <div
            className="flex items-start gap-1.5 rounded-[7px] p-2.5 text-xs"
            style={{
              backgroundColor: 'var(--accent-teal-soft)',
              color: 'var(--accent-teal-text)',
            }}
          >
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              密钥仅保存在你当前浏览器的本地存储中，请求直接从浏览器发往你指定的接口，不经任何第三方中转。
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                onSave({ ...DEFAULT_VISION_CONFIG })
                onClose()
              }}
              className="rounded-[7px] px-3 py-1.5 text-xs font-semibold cursor-pointer"
              style={{
                color: 'var(--accent-crimson-text)',
                backgroundColor: 'var(--accent-crimson-soft)',
              }}
            >
              清除密钥
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-[7px] px-3 py-1.5 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--bg-surface-2)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                取消
              </button>
              <button
                type="submit"
                className="rounded-[7px] px-4 py-1.5 text-xs font-semibold cursor-pointer"
                style={{
                  backgroundColor: 'var(--accent-ember)',
                  color: '#ffffff',
                }}
              >
                保存配置
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
