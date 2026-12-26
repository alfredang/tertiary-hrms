"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { Pencil, X, Eye, EyeOff, Link2, CheckCircle2 } from "lucide-react";

interface QuickBooksCredentialsCardProps {
  clientId: string;
  clientSecret: string;
  refreshToken: string;
  realmId: string;
  redirectUri: string;
  proxyUrl: string;
}

export function QuickBooksCredentialsCard({
  clientId,
  clientSecret,
  refreshToken,
  realmId,
  redirectUri,
  proxyUrl,
}: QuickBooksCredentialsCardProps) {
  const router = useRouter();
  const { toast } = useToast();

  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ clientId, clientSecret, refreshToken, realmId, redirectUri, proxyUrl });
  const [visible, setVisible] = useState({ clientId: false, clientSecret: false, refreshToken: false });

  const isConnected = !!form.refreshToken && !!form.realmId;

  const toggleVisible = (field: keyof typeof visible) =>
    setVisible((prev) => ({ ...prev, [field]: !prev[field] }));

  const handleCancel = () => {
    setForm({ clientId, clientSecret, refreshToken, realmId, redirectUri, proxyUrl });
    setEditing(false);
  };

  const handleSave = async () => {
    if (!form.clientId.trim() || !form.clientSecret.trim()) {
      toast({
        title: "Error",
        description: "Client ID and Client Secret are required",
        variant: "destructive",
      });
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/settings/credentials", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          QUICKBOOKS_CLIENT_ID: form.clientId.trim(),
          QUICKBOOKS_CLIENT_SECRET: form.clientSecret.trim(),
          ...(form.refreshToken.trim() && { QUICKBOOKS_REFRESH_TOKEN: form.refreshToken.trim() }),
          ...(form.realmId.trim() && { QUICKBOOKS_REALM_ID: form.realmId.trim() }),
          ...(form.redirectUri.trim() && { QUICKBOOKS_REDIRECT_URI: form.redirectUri.trim() }),
          ...(form.proxyUrl.trim() && { QUICKBOOKS_PROXY_URL: form.proxyUrl.trim() }),
        }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Failed to save credentials");
      toast({ title: "Credentials saved", description: "QuickBooks credentials updated." });
      setEditing(false);
      router.refresh();
    } catch (e) {
      toast({ title: "Error", description: e instanceof Error ? e.message : "Failed to save credentials", variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const handleConnect = () => {
    window.open("/api/quickbooks/oauth/connect", "_blank", "width=600,height=700,noopener");
  };

  const mask = (val: string) =>
    val ? val.slice(0, 4) + "•".repeat(Math.max(0, val.length - 8)) + val.slice(-4) : "—";

  return (
    <Card className="bg-gray-950 border-gray-800">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CardTitle className="text-white">QuickBooks OAuth</CardTitle>
            {isConnected && (
              <span className="flex items-center gap-1 text-xs text-green-400 font-medium">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Connected
              </span>
            )}
          </div>
          {!editing ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setEditing(true)}
              className="text-gray-400 hover:text-white hover:bg-gray-800"
            >
              <Pencil className="h-4 w-4 mr-1" />
              Edit
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              onClick={handleCancel}
              className="text-gray-400 hover:text-white hover:bg-gray-800"
            >
              <X className="h-4 w-4 mr-1" />
              Cancel
            </Button>
          )}
        </div>
        <p className="text-sm text-gray-400 mt-1">
          OAuth 2.0 credentials from the{" "}
          <span className="text-gray-300">Intuit Developer Portal</span>. Save your Client ID and
          Secret first, then click Connect to authorise and generate the Refresh Token.
        </p>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* Client ID */}
        <div className="space-y-2">
          <Label className="text-gray-300">Client ID</Label>
          {editing ? (
            <div className="flex items-center gap-2">
              <Input
                type={visible.clientId ? "text" : "password"}
                value={form.clientId}
                onChange={(e) => setForm((p) => ({ ...p, clientId: e.target.value }))}
                className="bg-gray-900 border-gray-700 text-white"
                placeholder="Enter Client ID"
              />
              <button
                type="button"
                onClick={() => toggleVisible("clientId")}
                className="p-2 text-gray-400 hover:text-white transition-colors"
              >
                {visible.clientId ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          ) : (
            <p className="text-white font-mono text-sm bg-gray-900 rounded-md px-3 py-2 border border-gray-800">
              {clientId ? mask(clientId) : <span className="text-gray-500">Not set</span>}
            </p>
          )}
        </div>

        {/* Client Secret */}
        <div className="space-y-2">
          <Label className="text-gray-300">Client Secret</Label>
          {editing ? (
            <div className="flex items-center gap-2">
              <Input
                type={visible.clientSecret ? "text" : "password"}
                value={form.clientSecret}
                onChange={(e) => setForm((p) => ({ ...p, clientSecret: e.target.value }))}
                className="bg-gray-900 border-gray-700 text-white"
                placeholder="Enter Client Secret"
              />
              <button
                type="button"
                onClick={() => toggleVisible("clientSecret")}
                className="p-2 text-gray-400 hover:text-white transition-colors"
              >
                {visible.clientSecret ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          ) : (
            <p className="text-white font-mono text-sm bg-gray-900 rounded-md px-3 py-2 border border-gray-800">
              {clientSecret ? mask(clientSecret) : <span className="text-gray-500">Not set</span>}
            </p>
          )}
        </div>

        {editing && <p className="text-xs text-gray-500">Saved values are hidden. Leave a field as it is to keep it, or clear it and enter the whole new value.</p>}
        {editing && (
          <Button
            onClick={handleSave}
            disabled={saving}
            className="w-full bg-primary hover:bg-primary/90 text-on-color"
          >
            {saving ? "Saving..." : "Save Credentials"}
          </Button>
        )}

        {/* Divider */}
        <div className="border-t border-gray-800 pt-5 space-y-4">
          {/* Refresh Token */}
          <div className="space-y-2">
            <Label className="text-gray-300">
              Refresh Token{" "}
              <span className="text-xs text-gray-500 font-normal">(auto-set via Connect, or enter manually)</span>
            </Label>
            {editing ? (
              <div className="flex items-center gap-2">
                <Input
                  type={visible.refreshToken ? "text" : "password"}
                  value={form.refreshToken}
                  onChange={(e) => setForm((p) => ({ ...p, refreshToken: e.target.value }))}
                  className="bg-gray-900 border-gray-700 text-white"
                  placeholder="Enter Refresh Token"
                />
                <button
                  type="button"
                  onClick={() => toggleVisible("refreshToken")}
                  className="p-2 text-gray-400 hover:text-white transition-colors"
                >
                  {visible.refreshToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            ) : (
              <p className="text-white font-mono text-sm bg-gray-900 rounded-md px-3 py-2 border border-gray-800">
                {form.refreshToken ? mask(form.refreshToken) : <span className="text-gray-500">Not set</span>}
              </p>
            )}
          </div>

          {/* Realm ID */}
          <div className="space-y-2">
            <Label className="text-gray-300">
              Realm ID{" "}
              <span className="text-xs text-gray-500 font-normal">(auto-set via Connect, or enter manually)</span>
            </Label>
            {editing ? (
              <Input
                type="text"
                value={form.realmId}
                onChange={(e) => setForm((p) => ({ ...p, realmId: e.target.value }))}
                className="bg-gray-900 border-gray-700 text-white"
                placeholder="Enter Realm ID (Company ID)"
              />
            ) : (
              <p className="text-white font-mono text-sm bg-gray-900 rounded-md px-3 py-2 border border-gray-800">
                {form.realmId || <span className="text-gray-500">Not set</span>}
              </p>
            )}
          </div>

          {/* Proxy URL */}
          <div className="space-y-2">
            <Label className="text-gray-300">
              QB Proxy URL{" "}
              <span className="text-xs text-gray-500 font-normal">(reference project base URL for QB API routing)</span>
            </Label>
            {editing ? (
              <Input
                type="text"
                value={form.proxyUrl}
                onChange={(e) => setForm((p) => ({ ...p, proxyUrl: e.target.value }))}
                className="bg-gray-900 border-gray-700 text-white"
                placeholder="https://ai-lms-tms.tertiaryinfo.tech"
              />
            ) : (
              <p className="text-white font-mono text-sm bg-gray-900 rounded-md px-3 py-2 border border-gray-800 break-all">
                {form.proxyUrl || <span className="text-gray-500">Not set (direct QB API mode)</span>}
              </p>
            )}
          </div>

          {/* Redirect URI */}
          <div className="space-y-2">
            <Label className="text-gray-300">
              Redirect URI{" "}
              <span className="text-xs text-gray-500 font-normal">(must match Intuit Developer Portal)</span>
            </Label>
            {editing ? (
              <Input
                type="text"
                value={form.redirectUri}
                onChange={(e) => setForm((p) => ({ ...p, redirectUri: e.target.value }))}
                className="bg-gray-900 border-gray-700 text-white"
                placeholder="https://hrms.tertiaryinfotech.com/api/quickbooks/oauth/callback"
              />
            ) : (
              <p className="text-white font-mono text-sm bg-gray-900 rounded-md px-3 py-2 border border-gray-800 break-all">
                {form.redirectUri || <span className="text-gray-500">Auto (derived from app URL)</span>}
              </p>
            )}
          </div>

          {/* Connect button */}
          <Button
            type="button"
            onClick={handleConnect}
            className="bg-green-600 hover:bg-green-700 text-on-color gap-2"
          >
            <Link2 className="h-4 w-4" />
            {isConnected ? "Reconnect QuickBooks" : "Connect QuickBooks"}
          </Button>
          <p className="text-xs text-gray-500">
            Opens Intuit OAuth in a popup. Authorise access to automatically save the Refresh Token
            and Realm ID. Save your Client ID and Secret first.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
