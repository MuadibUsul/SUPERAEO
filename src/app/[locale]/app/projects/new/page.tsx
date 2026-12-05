import { WorkspaceHeading } from "@/components/layout/workspace-heading";
import { ProjectForm } from "@/components/project/project-form";
import { normalizeLocale } from "@/i18n/config";
import { getDictionary } from "@/i18n/dictionaries";

type PageProps = {
  params: Promise<{ locale: string }>;
};

export default async function NewProjectPage({ params }: PageProps) {
  const { locale: rawLocale } = await params;
  const locale = normalizeLocale(rawLocale);
  const dictionary = getDictionary(locale);
  const copy = dictionary.projectWizard;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-7">
      <WorkspaceHeading title={copy.title} description={copy.subtitle} />
      <ProjectForm locale={locale} />
    </div>
  );
}
