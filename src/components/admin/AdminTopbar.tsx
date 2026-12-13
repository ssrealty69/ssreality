'use client';

import { Menu, LogOut, KeyRound, Eye, EyeOff, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';

export default function AdminTopbar({ 
  setSidebarOpen 
}: { 
  setSidebarOpen: (val: boolean) => void 
}) {
  const router = useRouter();
  const [role, setRole] = useState('admin');
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);

  useEffect(() => {
    const getCookie = (name: string) => {
      const value = `; ${document.cookie}`;
      const parts = value.split(`; ${name}=`);
      if (parts.length === 2) return parts.pop()?.split(';').shift() || '';
      return '';
    };
    setRole(getCookie('admin_role') || 'admin');
  }, []);

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST' });
      toast.success('Logged out successfully');
      router.push('/admin/login');
      router.refresh();
    } catch {
      toast.error('Failed to logout');
    }
  };

  const resetPasswordModal = () => {
    setPasswordModalOpen(false);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowCurrent(false);
    setShowNew(false);
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentPassword || !newPassword) {
      toast.error('Please fill all required fields');
      return;
    }
    if (newPassword.trim().length < 8) {
      toast.error('New password must be at least 8 characters');
      return;
    }
    if (newPassword.trim() !== confirmPassword.trim()) {
      toast.error('New password and confirm password do not match');
      return;
    }

    setSavingPassword(true);
    try {
      const res = await fetch('/api/admin/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword,
          newPassword: newPassword.trim(),
          confirmPassword: confirmPassword.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        toast.error(data?.error || 'Failed to update password');
        return;
      }
      toast.success('Password updated successfully!');
      resetPasswordModal();
    } catch {
      toast.error('Network error while updating password');
    } finally {
      setSavingPassword(false);
    }
  };

  const isStandardAdmin = role === 'admin';

  return (
    <>
      <header className="h-16 bg-white border-b border-[#E8D5A3] flex items-center justify-between px-4 sticky top-0 z-30">
        <div className="flex items-center gap-4">
          <button
            onClick={() => setSidebarOpen(true)}
            className="lg:hidden p-2 -ml-2 text-[#6b6450] hover:text-[#C9A227] hover:bg-[#C9A227]/10 rounded-lg transition-colors"
          >
            <Menu size={24} />
          </button>
          <h2 className="text-[#1A1800] font-bold hidden sm:block">SS Realty Management</h2>
        </div>

        <div className="flex items-center gap-3 sm:gap-4">
          <button
            onClick={async () => {
              try {
                const res = await fetch('/api/admin/cache', { method: 'POST' });
                if (res.ok) {
                  toast.success('Cache cleared successfully!');
                } else {
                  toast.error('Failed to clear cache');
                }
              } catch {
                toast.error('Failed to clear cache');
              }
            }}
            className="flex items-center gap-2 text-sm font-bold text-[#1A1800] bg-[#C9A227]/10 hover:bg-[#C9A227]/20 border border-[#C9A227]/30 px-3 sm:px-4 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-[#C9A227] animate-pulse" />
            <span className="hidden sm:inline">Clear Cache</span>
          </button>

          {isStandardAdmin && (
            <button
              type="button"
              onClick={() => setPasswordModalOpen(true)}
              className="flex items-center gap-1.5 text-sm font-semibold text-[#1A1800] bg-gray-100 hover:bg-gray-200 border border-gray-200 px-3 py-2 rounded-lg transition-colors cursor-pointer"
              title="Change Admin Password"
            >
              <KeyRound size={16} className="text-[#C9A227]" />
              <span className="hidden md:inline">Change Password</span>
            </button>
          )}

          <div className="hidden sm:flex flex-col items-end mr-2 border-r border-[#E8D5A3] pr-4">
            <span className="text-sm font-bold text-[#1A1800]">Admin</span>
            <span className="text-[11px] text-[#6b6450] font-medium">Portal</span>
          </div>
          
          <button
            onClick={handleLogout}
            className="flex items-center gap-2 text-sm font-medium text-red-600 hover:text-red-700 hover:bg-red-50 px-3 py-2 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut size={18} />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      {isStandardAdmin && passwordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl border border-[#E8D5A3]">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2.5">
                <div className="p-2 rounded-xl bg-amber-50 text-[#C9A227] border border-amber-100">
                  <KeyRound size={18} />
                </div>
                <div>
                  <h3 className="text-base font-bold text-[#1A1800]">Change Password</h3>
                  <p className="text-xs text-[#6b6450]">Update your admin login password</p>
                </div>
              </div>
              <button
                type="button"
                onClick={resetPasswordModal}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handlePasswordChange} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  Current Password
                </label>
                <div className="relative">
                  <input
                    type={showCurrent ? 'text' : 'password'}
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    placeholder="Enter current password"
                    required
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 pr-10 text-sm text-gray-900 focus:border-[#C9A227] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCurrent(!showCurrent)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                  >
                    {showCurrent ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  New Password (min 8 characters)
                </label>
                <div className="relative">
                  <input
                    type={showNew ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new password"
                    minLength={8}
                    required
                    className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 pr-10 text-sm text-gray-900 focus:border-[#C9A227] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNew(!showNew)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                  >
                    {showNew ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  Confirm New Password
                </label>
                <input
                  type={showNew ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  minLength={8}
                  required
                  className="w-full rounded-xl border border-gray-200 px-3.5 py-2.5 text-sm text-gray-900 focus:border-[#C9A227] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={savingPassword}
                  onClick={resetPasswordModal}
                  className="px-4 py-2 text-xs font-bold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPassword}
                  className="px-4 py-2 text-xs font-bold text-white bg-[#1A1800] hover:bg-black rounded-xl transition-colors cursor-pointer disabled:opacity-60"
                >
                  {savingPassword ? 'Updating...' : 'Update Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
