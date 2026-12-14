import { contextBridge, ipcRenderer } from 'electron';

export interface SextantBridge {
  bootstrap: () => Promise<any>;
  saveProviders: (providers: any[]) => Promise<any>;
  applyOpenLuxTemplate: () => Promise<any>;
  testProvider: (provider: any, modelOverride?: string) => Promise<any>;
  saveAgents: (agents: any[]) => Promise<any>;
  savePlaybooks: (playbooks: any[]) => Promise<any>;
  exportPlaybookYaml: (playbook: any) => Promise<any>;
  importPlaybookYaml: () => Promise<any>;
  saveSettings: (settings: any) => Promise<any>;
  saveMemory: (profile: any) => Promise<any>;
  pickMemoryFile: () => Promise<any>;
  importMemoryReport: (payload: {
    title: string;
    source: string;
    date: string;
    content: string;
    mode: 'append' | 'ai_merge';
  }) => Promise<any>;
  compactMemoryWithAI: () => Promise<any>;
  saveVerdictToMemory: (sessionId: string) => Promise<any>;
  pickFiles: () => Promise<any[]>;
  parseDroppedFiles: (files: Array<{ name: string; mimeType?: string; base64: string }>) => Promise<any[]>;
  loadSession: (id: string) => Promise<any>;
  deleteSession: (id: string) => Promise<any>;
  exportMarkdown: (session: any, lang: 'zh-CN' | 'en-US') => Promise<any>;
  getMarkdownString: (session: any, lang: 'zh-CN' | 'en-US') => Promise<string>;
  runSession: (payload: any) => Promise<any>;
  rejudgeSession: (payload: { sessionId: string; judgeAgentId: string }) => Promise<any>;
  abortRun: () => Promise<any>;
  onRunEvent: (listener: (evt: any) => void) => () => void;
}

const api: SextantBridge = {
  bootstrap: () => ipcRenderer.invoke('sextant:bootstrap'),
  saveProviders: (providers) => ipcRenderer.invoke('sextant:saveProviders', providers),
  applyOpenLuxTemplate: () => ipcRenderer.invoke('sextant:applyOpenLuxTemplate'),
  testProvider: (provider, modelOverride) => ipcRenderer.invoke('sextant:testProvider', provider, modelOverride),
  saveAgents: (agents) => ipcRenderer.invoke('sextant:saveAgents', agents),
  savePlaybooks: (playbooks) => ipcRenderer.invoke('sextant:savePlaybooks', playbooks),
  exportPlaybookYaml: (playbook) => ipcRenderer.invoke('sextant:exportPlaybookYaml', playbook),
  importPlaybookYaml: () => ipcRenderer.invoke('sextant:importPlaybookYaml'),
  saveSettings: (settings) => ipcRenderer.invoke('sextant:saveSettings', settings),
  saveMemory: (profile) => ipcRenderer.invoke('sextant:saveMemory', profile),
  pickMemoryFile: () => ipcRenderer.invoke('sextant:pickMemoryFile'),
  importMemoryReport: (payload) => ipcRenderer.invoke('sextant:importMemoryReport', payload),
  compactMemoryWithAI: () => ipcRenderer.invoke('sextant:compactMemoryWithAI'),
  saveVerdictToMemory: (sessionId) => ipcRenderer.invoke('sextant:saveVerdictToMemory', sessionId),
  pickFiles: () => ipcRenderer.invoke('sextant:pickFiles'),
  parseDroppedFiles: (files) => ipcRenderer.invoke('sextant:parseDroppedFiles', files),
  loadSession: (id) => ipcRenderer.invoke('sextant:loadSession', id),
  deleteSession: (id) => ipcRenderer.invoke('sextant:deleteSession', id),
  exportMarkdown: (session, lang) => ipcRenderer.invoke('sextant:exportMarkdown', session, lang),
  getMarkdownString: (session, lang) => ipcRenderer.invoke('sextant:getMarkdownString', session, lang),
  runSession: (payload) => ipcRenderer.invoke('sextant:runSession', payload),
  rejudgeSession: (payload) => ipcRenderer.invoke('sextant:rejudgeSession', payload),
  abortRun: () => ipcRenderer.invoke('sextant:abortRun'),
  onRunEvent: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, data: any) => listener(data);
    ipcRenderer.on('sextant:runEvent', handler);
    return () => ipcRenderer.removeListener('sextant:runEvent', handler);
  }
};

contextBridge.exposeInMainWorld('sextant', api);
