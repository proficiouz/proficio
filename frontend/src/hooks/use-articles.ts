"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api-client";
import type {
  Article,
  ArticleEmailAudience,
  CreateArticleInput,
  NewsCampaign,
} from "@/lib/types";

export function useArticlesAdmin() {
  return useQuery({
    queryKey: ["articles-admin"],
    queryFn: () => api.get<Article[]>("/articles", { limit: 50 }),
  });
}

/**
 * Ochiq (marketing) sahifalar yangiliklarni ISR bilan keshlaydi. Maqola
 * o'zgargach shu keshni darhol tozalaymiz — aks holda yangilik saytda
 * 5 daqiqagacha ko'rinmaydi. Xatosi jim yutiladi (admin ro'yxati baribir yangilanadi).
 */
async function revalidatePublicArticles() {
  try {
    await fetch("/api/revalidate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ tag: "articles" }),
    });
  } catch {
    // ahamiyatsiz — keyingi ISR aylanishi baribir yangilaydi
  }
}

function invalidate(qc: ReturnType<typeof useQueryClient>) {
  qc.invalidateQueries({ queryKey: ["articles-admin"] });
  void revalidatePublicArticles();
}

export function useCreateArticle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateArticleInput) => api.post<Article>("/articles", input),
    onSuccess: () => invalidate(qc),
  });
}

export function useUpdateArticle(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: Partial<CreateArticleInput>) => api.patch<Article>(`/articles/${id}`, input),
    onSuccess: () => invalidate(qc),
  });
}

export function useDeleteArticle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/articles/${id}`),
    onSuccess: () => invalidate(qc),
  });
}

/** GET /articles/:id/email/audience — qabul qiluvchilar soni va oxirgi kampaniya */
export function useArticleEmailAudience(id: string, enabled = true) {
  return useQuery({
    queryKey: ["article-email", id],
    queryFn: () => api.get<ArticleEmailAudience>(`/articles/${id}/email/audience`),
    enabled: enabled && !!id,
    retry: false,
  });
}

/** POST /articles/:id/email — yangilikni emailga navbatga qo'yish */
export function useSendArticleEmail(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (resend: boolean) =>
      api.post<NewsCampaign>(`/articles/${id}/email`, { resend }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["article-email", id] }),
  });
}
