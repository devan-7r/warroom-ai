import type { TaskCategory, TaskComplexity } from "@/shared/types/warroom";

export interface ExamplePrompt {
  title: string;
  category: TaskCategory;
  complexity: TaskComplexity;
  prompt: string;
}

export const EXAMPLE_PROMPTS: ExamplePrompt[] = [
  {
    title: "Student Management System",
    category: "Software Engineering",
    complexity: "high",
    prompt:
      "Design a complete student management system with authentication, database, backend APIs and an admin dashboard.",
  },
  {
    title: "Real-Time Fraud Detection Pipeline",
    category: "Data Analysis",
    complexity: "high",
    prompt:
      "Architect a low-latency payment fraud detection pipeline processing 5,000 transactions/sec with feature engineering, drift monitoring, and human review escalation.",
  },
  {
    title: "SaaS Multi-Tenant Migration Strategy",
    category: "Project Planning",
    complexity: "medium",
    prompt:
      "Create a phased migration plan to convert a single-tenant B2B analytics platform into a secure multi-tenant SaaS with zero downtime and tenant-level isolation.",
  },
  {
    title: "AI Customer Support ROI & GTM Plan",
    category: "Business",
    complexity: "medium",
    prompt:
      "Evaluate the build-vs-buy economics, rollout risks, SLA guarantees, and 6-month go-to-market strategy for an AI-assisted enterprise support desk.",
  },
];
