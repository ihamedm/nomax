import { useEffect, type ReactNode } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { Placeholder } from "@tiptap/extensions";

import { TablerIcon } from "@/components/ui/icons";
import { cn } from "@/lib/cn";

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
}

const ALIGN_ICONS: Record<string, { x: number; w: number }[]> = {
  right: [11, 12, 9, 12].map((w) => ({ x: 14 - w, w })),
  center: [11, 12, 9, 12].map((w) => ({ x: 8 - w / 2, w })),
  left: [11, 12, 9, 12].map((w) => ({ x: 2, w })),
  justify: [12, 12, 12, 12].map((w) => ({ x: 2, w })),
};

function AlignIcon({ align }: { align: string }) {
  return (
    <svg viewBox="0 0 16 16" className="h-3.5 w-3.5 fill-current" aria-hidden>
      {ALIGN_ICONS[align].map((line, index) => (
        <rect
          key={index}
          x={line.x}
          y={2.5 + index * 3}
          width={line.w}
          height={1.5}
          rx={0.75}
        />
      ))}
    </svg>
  );
}

function ToolButton({
  onClick,
  active = false,
  title,
  children,
}: {
  onClick: () => void;
  active?: boolean;
  title: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "flex h-7 min-w-7 items-center justify-center rounded-md px-1.5 text-xs font-bold transition-colors",
        active ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-200/70",
      )}
    >
      {children}
    </button>
  );
}

/** WYSIWYG editor for post bodies; saves HTML that `lib/rich-text` sanitizes. */
export function RichTextEditor({ value, onChange, placeholder }: RichTextEditorProps) {
  const editor = useEditor({
    extensions: [
      // Post bodies only need H2/H3; larger headings belong to the page title.
      StarterKit.configure({ heading: { levels: [2, 3] } }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
    ],
    content: value,
    shouldRerenderOnTransaction: true,
    onUpdate: ({ editor: current }) => onChange(current.getHTML()),
    editorProps: {
      attributes: {
        dir: "rtl",
        "aria-label": "متن پست",
        class: "rich-text min-h-[140px] px-3 py-2.5 text-sm leading-7 text-slate-700 outline-hidden",
      },
    },
  });

  // Opening the edit modal for another post swaps the value under the editor.
  useEffect(() => {
    if (editor && value !== editor.getHTML()) {
      editor.commands.setContent(value || "", { emitUpdate: false });
    }
  }, [editor, value]);

  if (!editor) return null;

  const setLink = () => {
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("آدرس پیوند", previous ?? "https://");
    if (url === null) return;
    if (url === "") {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url }).run();
  };

  return (
    <div className="mt-1 overflow-hidden rounded-xl border border-slate-200 bg-white focus-within:border-brand-400">
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-100 bg-slate-50 px-2 py-1.5">
        <ToolButton
          title="پررنگ"
          active={editor.isActive("bold")}
          onClick={() => editor.chain().focus().toggleBold().run()}
        >
          <span className="font-black">B</span>
        </ToolButton>
        <ToolButton
          title="کج"
          active={editor.isActive("italic")}
          onClick={() => editor.chain().focus().toggleItalic().run()}
        >
          <span className="italic">I</span>
        </ToolButton>
        <ToolButton
          title="زیرخط"
          active={editor.isActive("underline")}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
        >
          <span className="underline">U</span>
        </ToolButton>
        {(
          [
            ["right", "راست"],
            ["center", "وسط"],
            ["left", "چپ"],
            ["justify", "دوطرفه"],
          ] as const
        ).map(([align, label]) => (
          <ToolButton
            key={align}
            title={`هم‌ترازی ${label}`}
            active={editor.isActive({ textAlign: align })}
            onClick={() => editor.chain().focus().setTextAlign(align).run()}
          >
            <AlignIcon align={align} />
          </ToolButton>
        ))}
        <ToolButton
          title="سرتیتر ۲"
          active={editor.isActive("heading", { level: 2 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        >
          H2
        </ToolButton>
        <ToolButton
          title="سرتیتر ۳"
          active={editor.isActive("heading", { level: 3 })}
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        >
          H3
        </ToolButton>
        <ToolButton
          title="فهرست نقطه‌ای"
          active={editor.isActive("bulletList")}
          onClick={() => editor.chain().focus().toggleBulletList().run()}
        >
          <TablerIcon name="list" className="h-4 w-4" />
        </ToolButton>
        <ToolButton
          title="فهرست شماره‌دار"
          active={editor.isActive("orderedList")}
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
        >
          <TablerIcon name="list-numbers" className="h-4 w-4" />
        </ToolButton>
        <ToolButton
          title="پیوند"
          active={editor.isActive("link")}
          onClick={setLink}
        >
          <TablerIcon name="link" className="h-4 w-4" />
        </ToolButton>
        <ToolButton
          title="حذف قالب‌بندی"
          onClick={() => editor.chain().focus().clearNodes().unsetAllMarks().run()}
        >
          <TablerIcon name="x" className="h-4 w-4" />
        </ToolButton>
      </div>

      <EditorContent editor={editor} />
    </div>
  );
}
