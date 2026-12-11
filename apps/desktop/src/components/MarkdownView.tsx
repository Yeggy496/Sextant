import React, { useMemo } from 'react';
import { renderMarkdownToHtml } from '../utils/markdown.js';

interface MarkdownViewProps {
  content: string;
  className?: string;
}

export const MarkdownView: React.FC<MarkdownViewProps> = ({ content, className = '' }) => {
  const html = useMemo(() => renderMarkdownToHtml(content), [content]);
  return <div className={`md-body ${className}`} dangerouslySetInnerHTML={{ __html: html }} />;
};
