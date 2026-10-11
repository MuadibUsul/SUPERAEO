import type { SubjectEntityType } from "@/generated/prisma/client";

/**
 * Pure vocabulary types shared by the prompt builders (ai/prompts), workflow
 * services, and subject-service itself. Kept free of imports from any service
 * module so both ai/ and projects/ can reference it without creating a
 * cross-module dependency.
 */

export type SubjectComparison = {
  name: string;
  domain: string | null;
  category: string;
};

export type SubjectContext = {
  subjectId: string;
  projectId: string;
  entityType: SubjectEntityType;
  subjectName: string;
  canonicalName: string;
  websiteUrl: string;
  category: string;
  market: string;
  language: string;
  desiredUnderstanding: string;
  aliases: string[];
  comparisons: SubjectComparison[];
  legacy: {
    brandName: string;
    domain: string;
    industry: string;
    targetMarket: string;
  };
};
