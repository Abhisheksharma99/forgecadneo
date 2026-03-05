/**
 * Chat Refinement - NeoCad-style iterative model improvement with image support
 *
 * Chat with AI to refine the model:
 * - "Make the holes larger"
 * - "Add fillets to the corners"
 * - "The height should be 30mm"
 *
 * NEW FEATURES:
 * - Attach images to messages
 * - Reference previously extracted crop views
 * - Pass OpenSCAD compilation errors
 */

import { useState, useRef, useEffect, useCallback } from 'react';
import { Send, Loader2, Undo2, MessageSquare, User, Bot, Image, X, ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import type { ChatMessage } from '@/api/hybridAPI';
import { useRefinementInfo } from '@/hooks/useQueries';

export interface CropReference {
  id: string;
  type: string;
  url: string;
}

interface ChatRefinementProps {
  chatHistory: ChatMessage[];
  onSendMessage: (message: string, options?: {
    imageData?: string;
    referenceCrops?: string[];
    errorMessage?: string;
  }) => Promise<void>;
  onUndo: () => Promise<void>;
  canUndo: boolean;
  isLoading: boolean;
  disabled?: boolean;
  availableCrops?: CropReference[];  // Available crops from previous steps
  errorMessage?: string;  // OpenSCAD compilation error to pass
  sessionId?: string;  // For refinement info tracking
}

export default function ChatRefinement({
  chatHistory,
  onSendMessage,
  onUndo,
  canUndo,
  isLoading,
  disabled = false,
  availableCrops = [],
  errorMessage,
  sessionId,
}: ChatRefinementProps) {
  const { data: refinementInfo } = useRefinementInfo(sessionId ?? null);
  const [message, setMessage] = useState('');
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [attachedImagePreview, setAttachedImagePreview] = useState<string | null>(null);
  const [selectedCrops, setSelectedCrops] = useState<string[]>([]);
  const [showCropSelector, setShowCropSelector] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatHistory]);

  // Auto-resize textarea
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.style.height = 'auto';
      inputRef.current.style.height = `${Math.min(inputRef.current.scrollHeight, 120)}px`;
    }
  }, [message]);

  const handleImageSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Create preview
    const previewUrl = URL.createObjectURL(file);
    setAttachedImagePreview(previewUrl);

    // Convert to base64
    const reader = new FileReader();
    reader.onload = () => {
      setAttachedImage(reader.result as string);
    };
    reader.readAsDataURL(file);
  }, []);

  const clearAttachedImage = useCallback(() => {
    setAttachedImage(null);
    setAttachedImagePreview(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, []);

  const toggleCropSelection = useCallback((cropId: string) => {
    setSelectedCrops(prev =>
      prev.includes(cropId)
        ? prev.filter(id => id !== cropId)
        : [...prev, cropId]
    );
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!message.trim() || isLoading || disabled) return;

    const msg = message.trim();
    setMessage('');

    // Build options
    const options: { imageData?: string; referenceCrops?: string[]; errorMessage?: string } = {};

    if (attachedImage) {
      options.imageData = attachedImage;
      clearAttachedImage();
    }

    if (selectedCrops.length > 0) {
      options.referenceCrops = selectedCrops;
      setSelectedCrops([]);
    }

    if (errorMessage) {
      options.errorMessage = errorMessage;
    }

    await onSendMessage(msg, Object.keys(options).length > 0 ? options : undefined);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const suggestions = [
    'Make the holes larger',
    'Add rounded corners',
    'Increase the height',
    'Add more mounting holes',
    'Make the walls thicker',
  ];

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-[var(--success)]" />
          <span className="text-sm font-medium text-[var(--text-secondary)]">Refine with AI</span>
          {refinementInfo && (
            refinementInfo.free_limit === -1 ? (
              <span className="flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[var(--success)]/15 text-[var(--success)]">
                <Sparkles className="w-2.5 h-2.5" />Free
              </span>
            ) : refinementInfo.free_limit > 0 && (
              refinementInfo.remaining > 0 ? (
                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[var(--accent)]/15 text-[var(--accent)]" style={{ fontFamily: 'var(--font-mono)' }}>
                  {refinementInfo.remaining} free left
                </span>
              ) : (
                <span className="px-1.5 py-0.5 text-[10px] font-semibold rounded bg-[var(--warning)]/15 text-[var(--warning)]" style={{ fontFamily: 'var(--font-mono)' }}>
                  1 credit/msg
                </span>
              )
            )
          )}
        </div>
        {canUndo && (
          <button
            onClick={onUndo}
            disabled={isLoading || disabled}
            className="flex items-center gap-1 px-2 py-1 text-xs rounded bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] text-[var(--text-secondary)] transition-colors disabled:opacity-50"
          >
            <Undo2 className="w-3 h-3" />
            Undo
          </button>
        )}
      </div>

      {/* Error Banner */}
      {errorMessage && (
        <div className="mx-3 mt-3 p-2 rounded bg-red-900/30 border border-red-700">
          <p className="text-xs text-[var(--error)] font-medium mb-1">OpenSCAD Error Detected:</p>
          <p className="text-xs text-red-300 font-mono">{errorMessage.slice(0, 100)}...</p>
          <p className="text-xs text-[var(--error)] mt-1">This will be sent with your next message for auto-fixing.</p>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3">
        {chatHistory.length === 0 ? (
          <div className="text-center py-8">
            <Bot className="w-10 h-10 mx-auto mb-3 text-[var(--text-subtle)]" />
            <p className="text-sm text-[var(--text-muted)] mb-4">
              Chat to refine your model
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion}
                  onClick={() => setMessage(suggestion)}
                  disabled={disabled}
                  className="px-3 py-1.5 text-xs rounded-full bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-secondary)] transition-colors disabled:opacity-50"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {chatHistory.map((msg, index) => (
              <div
                key={index}
                className={`flex gap-2 ${
                  msg.role === 'user' ? 'flex-row-reverse' : ''
                }`}
              >
                <div
                  className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${
                    msg.role === 'user' ? 'bg-[var(--accent)]' : 'bg-green-600'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <User className="w-4 h-4 text-white" />
                  ) : (
                    <Bot className="w-4 h-4 text-white" />
                  )}
                </div>
                <div
                  className={`max-w-[80%] px-3 py-2 rounded-lg text-sm ${
                    msg.role === 'user'
                      ? 'bg-[var(--accent-muted)] text-[var(--text-primary)] border border-[var(--accent)]/20'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            ))}
            {isLoading && (
              <div className="flex gap-2">
                <div className="w-7 h-7 rounded-full bg-green-600 flex items-center justify-center">
                  <Bot className="w-4 h-4 text-white" />
                </div>
                <div className="px-3 py-2 rounded-lg bg-[var(--bg-elevated)]">
                  <Loader2 className="w-4 h-4 animate-spin text-[var(--text-muted)]" />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Attachments Preview */}
      {(attachedImagePreview || selectedCrops.length > 0) && (
        <div className="px-3 py-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]/50">
          <p className="text-xs text-[var(--text-muted)] mb-2">Attachments:</p>
          <div className="flex flex-wrap gap-2">
            {attachedImagePreview && (
              <div className="relative group">
                <img
                  src={attachedImagePreview}
                  alt="Attached"
                  className="w-12 h-12 object-cover rounded border border-[var(--border-default)]"
                />
                <button
                  onClick={clearAttachedImage}
                  className="absolute -top-1 -right-1 w-4 h-4 bg-red-600 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <X className="w-3 h-3 text-white" />
                </button>
              </div>
            )}
            {selectedCrops.map(cropId => (
              <div key={cropId} className="relative group">
                <div className="w-12 h-12 bg-[var(--bg-elevated)] rounded border border-[var(--border-default)] flex items-center justify-center text-xs text-[var(--text-muted)]">
                  {cropId}
                </div>
                <button
                  onClick={() => toggleCropSelection(cropId)}
                  className="absolute -top-1 -right-1 w-4 h-4 bg-red-600 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                >
                  <X className="w-3 h-3 text-white" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Crop Selector */}
      {availableCrops.length > 0 && (
        <div className="px-3 py-2 border-t border-[var(--border-subtle)]">
          <button
            onClick={() => setShowCropSelector(!showCropSelector)}
            className="flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-secondary)]"
          >
            {showCropSelector ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            Reference view crops ({availableCrops.length} available)
          </button>
          {showCropSelector && (
            <div className="mt-2 flex flex-wrap gap-2">
              {availableCrops.map(crop => (
                <button
                  key={crop.id}
                  onClick={() => toggleCropSelection(crop.id)}
                  className={`px-2 py-1 text-xs rounded ${
                    selectedCrops.includes(crop.id)
                      ? 'bg-[var(--accent)] text-white'
                      : 'bg-[var(--bg-elevated)] text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  {crop.id} ({crop.type})
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Input */}
      <form onSubmit={handleSubmit} className="p-3 border-t border-[var(--border-subtle)]">
        <div className="flex gap-2">
          {/* Hidden file input */}
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageSelect}
            className="hidden"
          />

          {/* Image attach button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading || disabled}
            className="px-2 py-2 bg-[var(--bg-elevated)] hover:bg-[var(--bg-card)] text-[var(--text-muted)] hover:text-[var(--text-secondary)] rounded-lg transition-colors disabled:opacity-50"
            title="Attach image"
          >
            <Image className="w-4 h-4" />
          </button>

          <textarea
            ref={inputRef}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Describe changes... (e.g., 'Make holes 10mm')"
            disabled={isLoading || disabled}
            rows={1}
            className="flex-1 px-3 py-2 text-sm bg-[var(--bg-elevated)] border border-[var(--border-default)] rounded-lg text-[var(--text-secondary)] placeholder-[var(--text-subtle)] resize-none focus:outline-none focus:border-[var(--accent)] disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!message.trim() || isLoading || disabled}
            className="px-3 py-2 bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-[var(--bg-root)] rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </button>
        </div>
        <p className="mt-1.5 text-xs text-[var(--text-subtle)]">
          Press Enter to send, Shift+Enter for new line. Attach images or reference crops for context.
        </p>
      </form>
    </div>
  );
}
