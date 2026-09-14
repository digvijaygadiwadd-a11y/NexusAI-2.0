import React, { useState } from 'react';
import { 
  ShieldCheck, 
  User, 
  Lock, 
  KeyRound, 
  LogOut, 
  CheckCircle2, 
  AlertCircle, 
  X, 
  Shield, 
  Sparkles, 
  ChevronRight,
  Copy,
  Check,
  Terminal,
  Code2
} from 'lucide-react';
import { UserRole } from '../types.js';
import { api, getAuthToken } from '../utils/api.js';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: { username: string; role: UserRole } | null;
  onLoginSuccess: (user: { username: string; role: UserRole }) => void;
  onLogout: () => void;
}

const PRESET_ACCOUNTS: Array<{
  role: UserRole;
  username: string;
  badgeColor: string;
  description: string;
  permissions: string[];
}> = [
  {
    role: 'Admin',
    username: 'admin',
    badgeColor: 'bg-rose-500/10 text-rose-300 border-rose-500/30',
    description: 'Complete system control, dataset deletion, raw SQL execution, user administration',
    permissions: ['Upload Datasets', 'Raw SQL Execution', 'Manage Users', 'Export Reports', 'View Lineage']
  },
  {
    role: 'Analyst',
    username: 'analyst',
    badgeColor: 'bg-indigo-500/10 text-indigo-300 border-indigo-500/30',
    description: 'Data ingestion, schema profiling, SQL studio queries, AI business diagnoses',
    permissions: ['Upload Datasets', 'Raw SQL Execution', 'Export Reports', 'View Lineage']
  },
  {
    role: 'Manager',
    username: 'manager',
    badgeColor: 'bg-amber-500/10 text-amber-300 border-amber-500/30',
    description: 'Executive dashboards, KPI monitoring, what-if simulations, forecasting',
    permissions: ['View KPIs', 'What-If Simulation', 'Forecasting', 'Export Reports']
  }
];

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  onLoginSuccess,
  onLogout
}) => {
  const [activeMode, setActiveMode] = useState<'quick' | 'custom' | 'token'>('quick');
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [selectedRole, setSelectedRole] = useState<UserRole>('Analyst');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [hasCopiedToken, setHasCopiedToken] = useState(false);
  const [hasCopiedCurl, setHasCopiedCurl] = useState(false);

  if (!isOpen) return null;

  const handleQuickLogin = async (role: UserRole, username: string) => {
    setIsLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const res = await api.login(username, 'NexusAI@2026');
      onLoginSuccess({ username: res.user.username, role: res.user.role });
      setSuccessMessage(`Authenticated as ${res.user.username} (${res.user.role}) with valid JWT`);
      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err: any) {
      // Fallback through setSession
      try {
        const session = await api.setSession(role, username);
        onLoginSuccess({ username: session.username, role: session.role });
        setSuccessMessage(`Signed in as ${session.username} (${session.role})`);
        setTimeout(() => onClose(), 700);
      } catch (fallbackErr: any) {
        setErrorMessage(fallbackErr.message || 'Login failed');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleCustomLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!usernameInput.trim() || !passwordInput) {
      setErrorMessage('Please enter both username and password');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);
    try {
      const res = await api.login(usernameInput.trim(), passwordInput);
      onLoginSuccess({ username: res.user.username, role: res.user.role });
      setSuccessMessage(`Logged in successfully as ${res.user.username}`);
      setTimeout(() => onClose(), 700);
    } catch (err: any) {
      setErrorMessage(err.message || 'Invalid username or password');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignOut = async () => {
    setIsLoading(true);
    await api.logout();
    onLogout();
    setIsLoading(false);
    setSuccessMessage('Signed out');
    setTimeout(() => onClose(), 600);
  };

  const hasToken = Boolean(getAuthToken());

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200">
      <div 
        className="relative w-full max-w-xl bg-[#121217] border border-white/10 rounded-2xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/5 bg-[#16161c]">
          <div className="flex items-center space-x-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">Identity & RBAC Authentication</h2>
              <p className="text-xs text-slate-400">Bcrypt-hashed database authentication & Role-Based Access Control</p>
            </div>
          </div>
          <button 
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Current Active Session Status */}
        <div className="px-6 py-3.5 bg-white/[0.02] border-b border-white/5 flex items-center justify-between text-xs">
          <div className="flex items-center space-x-2.5">
            <div className={`w-2 h-2 rounded-full ${hasToken ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
            <span className="text-slate-400">Active User:</span>
            <span className="font-semibold text-white">{currentUser?.username || 'Unauthenticated'}</span>
            {currentUser && (
              <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                currentUser.role === 'Admin' ? 'bg-rose-500/10 text-rose-300 border-rose-500/30' :
                currentUser.role === 'Manager' ? 'bg-amber-500/10 text-amber-300 border-amber-500/30' :
                'bg-indigo-500/10 text-indigo-300 border-indigo-500/30'
              }`}>
                {currentUser.role}
              </span>
            )}
          </div>
          {currentUser && (
            <button
              onClick={handleSignOut}
              disabled={isLoading}
              className="flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 transition text-[11px] font-medium"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          )}
        </div>

        {/* Feedback messages */}
        {errorMessage && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}

        {successMessage && (
          <div className="mx-6 mt-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center space-x-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>{successMessage}</span>
          </div>
        )}

        {/* Body Content */}
        <div className="p-6 space-y-5">
          {/* Mode Selector */}
          <div className="flex rounded-xl bg-[#181820] p-1 border border-white/5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveMode('quick')}
              className={`flex-1 py-1.5 rounded-lg transition text-center ${
                activeMode === 'quick' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Demo RBAC Profiles
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('custom')}
              className={`flex-1 py-1.5 rounded-lg transition text-center ${
                activeMode === 'custom' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              Credential Login
            </button>
            <button
              type="button"
              onClick={() => setActiveMode('token')}
              className={`flex-1 py-1.5 rounded-lg transition text-center ${
                activeMode === 'token' ? 'bg-indigo-600 text-white shadow' : 'text-slate-400 hover:text-white'
              }`}
            >
              API & Bearer Token
            </button>
          </div>

          {activeMode === 'quick' ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Select an enterprise role to authenticate with a verified cryptographic JWT signed with role-based authorizations:
              </p>
              <div className="space-y-2.5">
                {PRESET_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.role}
                    type="button"
                    disabled={isLoading}
                    onClick={() => handleQuickLogin(acc.role, acc.username)}
                    className="w-full text-left p-3.5 rounded-xl bg-[#181820] hover:bg-[#1f1f2a] border border-white/5 hover:border-indigo-500/30 transition group flex items-start justify-between"
                  >
                    <div className="space-y-1 pr-3">
                      <div className="flex items-center space-x-2">
                        <span className="font-bold text-sm text-white">{acc.username}</span>
                        <span className={`text-[10px] px-2 py-0.5 rounded-md font-semibold border ${acc.badgeColor}`}>
                          {acc.role}
                        </span>
                        {currentUser?.username === acc.username && (
                          <span className="text-[10px] text-emerald-400 font-medium flex items-center space-x-1">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>Active</span>
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400">{acc.description}</p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {acc.permissions.map((perm) => (
                          <span key={perm} className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-slate-300 font-mono">
                            {perm}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="p-2 rounded-lg bg-white/5 group-hover:bg-indigo-600/20 group-hover:text-indigo-400 text-slate-400 transition self-center">
                      <ChevronRight className="w-4 h-4" />
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ) : activeMode === 'custom' ? (
            <form onSubmit={handleCustomLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Username or Enterprise Email</label>
                <div className="relative">
                  <User className="w-4 h-4 absolute left-3.5 top-3 text-slate-500" />
                  <input
                    type="text"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value)}
                    placeholder="e.g. admin or analyst@nexusai.enterprise"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#181820] border border-white/10 text-slate-200 text-xs focus:outline-none focus:border-indigo-500 transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 absolute left-3.5 top-3 text-slate-500" />
                  <input
                    type="password"
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Default password is NexusAI@2026"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-[#181820] border border-white/10 text-slate-200 text-xs focus:outline-none focus:border-indigo-500 transition"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1">Default seeded password: <code className="font-mono text-indigo-300">NexusAI@2026</code></p>
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition shadow-lg shadow-indigo-600/25 flex items-center justify-center space-x-2"
              >
                <KeyRound className="w-4 h-4" />
                <span>{isLoading ? 'Verifying with Bcrypt...' : 'Authenticate & Issue JWT'}</span>
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-slate-300">Active Bearer Token</span>
                  <button
                    type="button"
                    onClick={() => {
                      const token = getAuthToken();
                      if (token) {
                        navigator.clipboard?.writeText(token);
                        setHasCopiedToken(true);
                        setTimeout(() => setHasCopiedToken(false), 2000);
                      }
                    }}
                    className="flex items-center space-x-1 text-[11px] text-indigo-400 hover:text-indigo-300 font-medium transition"
                  >
                    {hasCopiedToken ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{hasCopiedToken ? 'Copied!' : 'Copy Token'}</span>
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-[#181820] border border-white/10 font-mono text-[11px] text-indigo-300/90 break-all max-h-24 overflow-y-auto select-all">
                  {getAuthToken() || 'No token found in current session. Select an RBAC profile above to issue a token.'}
                </div>
              </div>

              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-300">How to Provide the Bearer Token in Requests</span>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Pass the token in the standard HTTP <code className="text-indigo-300 bg-white/5 px-1 py-0.5 rounded">Authorization</code> header:
                </p>
                <div className="p-3 rounded-xl bg-[#14141c] border border-white/5 font-mono text-[11px] text-emerald-300 overflow-x-auto">
                  Authorization: Bearer &lt;YOUR_JWT_TOKEN&gt;
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-300">cURL Example</span>
                  <button
                    type="button"
                    onClick={() => {
                      const token = getAuthToken() || '<TOKEN>';
                      const curlCmd = `curl -X GET "${window.location.origin}/api/datasets" \\\n  -H "Authorization: Bearer ${token}"`;
                      navigator.clipboard?.writeText(curlCmd);
                      setHasCopiedCurl(true);
                      setTimeout(() => setHasCopiedCurl(false), 2000);
                    }}
                    className="flex items-center space-x-1 text-[11px] text-indigo-400 hover:text-indigo-300 font-medium transition"
                  >
                    {hasCopiedCurl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{hasCopiedCurl ? 'Copied Command!' : 'Copy cURL'}</span>
                  </button>
                </div>
                <div className="p-3 rounded-xl bg-[#14141c] border border-white/5 font-mono text-[10.5px] text-slate-300 overflow-x-auto whitespace-pre">
{`curl -X GET "${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}/api/datasets" \\
  -H "Authorization: Bearer ${getAuthToken() ? getAuthToken()!.slice(0, 24) + '...' : '<TOKEN>'}"`}
                </div>
              </div>

              <div className="p-3 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-[11px] text-indigo-300 space-y-1">
                <p className="font-semibold text-white flex items-center space-x-1.5">
                  <Terminal className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Programmatic Token Acquisition via API:</span>
                </p>
                <p className="text-slate-300">
                  <code className="text-indigo-200">POST /api/auth/login</code> with body:
                </p>
                <pre className="text-[10px] bg-black/40 p-2 rounded-lg font-mono text-emerald-400">
{`{
  "username": "admin",
  "password": "NexusAI@2026"
}`}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
