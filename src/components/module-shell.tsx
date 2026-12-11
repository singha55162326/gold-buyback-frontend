import Link from 'next/link';
import { AlertTriangle, ArrowLeft } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PageHead } from './page-head';

export interface ShellField {
  labelLo: string;
  hint?: string;
}

export interface ShellSection {
  titleLo: string;
  /** Column headers of the table this module renders. */
  columns?: string[];
  /** Form inputs this module collects. */
  fields?: ShellField[];
  /** Buttons/actions the TOR specifies for this module. */
  actions?: string[];
  note?: string;
}

export interface ModuleShellProps {
  titleLo: string;
  section: string;
  descriptionLo: string;
  sections: ShellSection[];
  /** Open questions or rules that must be confirmed before this is built. */
  openQuestions?: string[];
}

export function ModuleShell({
  titleLo,
  section,
  descriptionLo,
  sections,
  openQuestions,
}: ModuleShellProps) {
  return (
    <div className="space-y-6">
      <PageHead
        title={titleLo}
        subtitle={descriptionLo}
        actions={
          <>
            <Badge variant="gold">TOR {section}</Badge>
            <Badge variant="warning">ໜ້າຈໍຕົວຢ່າງ</Badge>
          </>
        }
      />

      <Alert variant="warning">
        <AlertTriangle className="h-4 w-4" aria-hidden="true" />
        <AlertDescription>
          ໂຄງສ້າງໜ້າຈໍນີ້ຖືກອອກແບບຕາມ TOR ແລ້ວ ແຕ່ຍັງບໍ່ໄດ້ເຊື່ອມກັບຖານຂໍ້ມູນ (Phase 2).
          ກະລຸນາກວດສອບວ່າ ຫົວຂໍ້ຕາຕະລາງ ແລະ ຊ່ອງປ້ອນຂໍ້ມູນ ຄົບຖ້ວນ ຫຼື ບໍ່.
        </AlertDescription>
      </Alert>

      {sections.map((s) => (
        <Card key={s.titleLo}>
          <CardHeader className="flex-row items-center justify-between space-y-0 border-b border-border py-3.5">
            <CardTitle className="text-sm font-semibold">{s.titleLo}</CardTitle>
            {s.actions && s.actions.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {s.actions.map((action) => (
                  <Button key={action} size="sm" variant="secondary" disabled>
                    {action}
                  </Button>
                ))}
              </div>
            )}
          </CardHeader>

          <CardContent className="p-5">
            {s.fields && s.fields.length > 0 && (
              <div className="mb-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {s.fields.map((field) => (
                  <div key={field.labelLo}>
                    <span className="label">{field.labelLo}</span>
                    <div className="flex h-10 items-center rounded-md border border-border bg-secondary px-3 text-sm text-muted-foreground">
                      {field.hint ?? '—'}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {s.columns && s.columns.length > 0 && (
              <Table>
                <TableHeader>
                  <TableRow>
                    {s.columns.map((col) => (
                      <TableHead key={col}>{col}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  <TableRow>
                    <TableCell
                      colSpan={s.columns.length}
                      className="py-8 text-center text-muted-foreground"
                    >
                      ຍັງບໍ່ມີຂໍ້ມູນ
                    </TableCell>
                  </TableRow>
                </TableBody>
              </Table>
            )}

            {s.note && <p className="mt-4 text-sm text-muted-foreground">{s.note}</p>}
          </CardContent>
        </Card>
      ))}

      {openQuestions && openQuestions.length > 0 && (
        <Card className="border-[var(--danger-border)]">
          <CardHeader className="border-b border-border py-3.5">
            <CardTitle className="text-sm font-semibold text-danger">
              ຄຳຖາມທີ່ຕ້ອງຢືນຢັນກ່ອນພັດທະນາ
            </CardTitle>
          </CardHeader>
          <CardContent className="p-5">
            <ul className="list-inside list-disc space-y-2 text-sm text-muted-foreground">
              {openQuestions.map((q) => (
                <li key={q}>{q}</li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <div>
        <Button asChild variant="ghost" size="sm">
          <Link href="/dashboard">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            ກັບໄປ Dashboard
          </Link>
        </Button>
      </div>
    </div>
  );
}
