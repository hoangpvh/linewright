CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider_id" text NOT NULL,
	"user_id" text NOT NULL,
	"access_token" text,
	"refresh_token" text,
	"id_token" text,
	"access_token_expires_at" timestamp with time zone,
	"refresh_token_expires_at" timestamp with time zone,
	"scope" text,
	"password" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"member_id" uuid,
	"member_name" text NOT NULL,
	"action" text NOT NULL,
	"subject" text NOT NULL,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "audit_log_id_pk" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "auth_rate_limit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"last_request" bigint NOT NULL,
	CONSTRAINT "auth_rate_limit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "bom" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "bom_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "bom_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "bom_itemId_version_unique" UNIQUE("item_id","version")
);
--> statement-breakpoint
CREATE TABLE "bom_line" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"bom_id" uuid NOT NULL,
	"component_id" uuid NOT NULL,
	"qty_per" numeric(14, 6) NOT NULL,
	"scrap_pct" numeric(6, 3) DEFAULT '0' NOT NULL,
	"position" integer NOT NULL,
	CONSTRAINT "bom_line_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "bom_line_bomId_componentId_unique" UNIQUE("bom_id","component_id"),
	CONSTRAINT "bom_line_qty" CHECK ("bom_line"."qty_per" > 0),
	CONSTRAINT "bom_line_scrap" CHECK ("bom_line"."scrap_pct" >= 0 and "bom_line"."scrap_pct" < 100)
);
--> statement-breakpoint
CREATE TABLE "defect" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"defect_code_id" uuid NOT NULL,
	"unit_event_id" uuid NOT NULL,
	"step_seq" integer,
	"found_at" timestamp with time zone NOT NULL,
	"resolution" text DEFAULT 'open' NOT NULL,
	"cause" text,
	"return_seq" integer,
	"resolved_by" uuid,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "defect_id_pk" PRIMARY KEY("id")
);
--> statement-breakpoint
CREATE TABLE "defect_code" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "defect_code_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "defect_code_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "defect_code_workspaceId_code_unique" UNIQUE("workspace_id","code")
);
--> statement-breakpoint
CREATE TABLE "invite" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"member_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"accepted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invite_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "invite_tokenHash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
CREATE TABLE "item" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"unit" text DEFAULT 'pcs' NOT NULL,
	"rounding_step" numeric(12, 4) DEFAULT '1' NOT NULL,
	"rework_limit" integer DEFAULT 3 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "item_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "item_workspaceId_code_unique" UNIQUE("workspace_id","code"),
	CONSTRAINT "item_kind" CHECK ("item"."kind" in ('product','subassembly','material')),
	CONSTRAINT "item_rounding" CHECK ("item"."rounding_step" > 0),
	CONSTRAINT "item_rework" CHECK ("item"."rework_limit" between 0 and 20)
);
--> statement-breakpoint
CREATE TABLE "line" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"shift_target" integer NOT NULL,
	"stall_minutes" integer DEFAULT 10 NOT NULL,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "line_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "line_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "line_workspaceId_code_unique" UNIQUE("workspace_id","code"),
	CONSTRAINT "line_target" CHECK ("line"."shift_target" between 0 and 1000000),
	CONSTRAINT "line_stall" CHECK ("line"."stall_minutes" between 1 and 240)
);
--> statement-breakpoint
CREATE TABLE "lot" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"code" text NOT NULL,
	"supplier" text DEFAULT '' NOT NULL,
	"qty_received" numeric(14, 4) NOT NULL,
	"blocked_at" timestamp with time zone,
	"block_reason" text,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lot_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "lot_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "lot_workspaceId_code_unique" UNIQUE("workspace_id","code"),
	CONSTRAINT "lot_qty" CHECK ("lot"."qty_received" > 0)
);
--> statement-breakpoint
CREATE TABLE "member" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" text,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"badge_code" text NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "member_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "member_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "member_workspaceId_badgeCode_unique" UNIQUE("workspace_id","badge_code"),
	CONSTRAINT "member_workspaceId_userId_unique" UNIQUE("workspace_id","user_id"),
	CONSTRAINT "member_role" CHECK ("member"."role" in ('admin','planner','line_leader','operator'))
);
--> statement-breakpoint
CREATE TABLE "pairing_code" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"line_id" uuid NOT NULL,
	"station_id" uuid,
	"code_hash" text NOT NULL,
	"created_by" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	CONSTRAINT "pairing_code_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "pairing_code_codeHash_unique" UNIQUE("code_hash")
);
--> statement-breakpoint
CREATE TABLE "rate_limit" (
	"key" text PRIMARY KEY NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"hits" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "routing" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" uuid,
	CONSTRAINT "routing_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "routing_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "routing_itemId_lineId_version_unique" UNIQUE("item_id","line_id","version")
);
--> statement-breakpoint
CREATE TABLE "routing_step" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"routing_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"cycle_seconds" integer NOT NULL,
	CONSTRAINT "routing_step_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "routing_step_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "routing_step_routingId_seq_unique" UNIQUE("routing_id","seq"),
	CONSTRAINT "routing_step_cycle" CHECK ("routing_step"."cycle_seconds" between 1 and 86400)
);
--> statement-breakpoint
CREATE TABLE "routing_step_material" (
	"workspace_id" uuid NOT NULL,
	"step_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	CONSTRAINT "routing_step_material_step_id_item_id_pk" PRIMARY KEY("step_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "routing_step_station" (
	"workspace_id" uuid NOT NULL,
	"step_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	CONSTRAINT "routing_step_station_step_id_station_id_pk" PRIMARY KEY("step_id","station_id")
);
--> statement-breakpoint
CREATE TABLE "scan_event" (
	"id" uuid NOT NULL,
	"workspace_id" uuid NOT NULL,
	"terminal_id" uuid NOT NULL,
	"seq" bigint NOT NULL,
	"type" text NOT NULL,
	"line_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"operator_id" uuid,
	"unit_id" uuid,
	"code" text NOT NULL,
	"defect_code" text,
	"unattended" boolean NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"outcome" text NOT NULL,
	"reason" text,
	"detail" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"lots" jsonb,
	"settled_at" timestamp with time zone,
	"handled_at" timestamp with time zone,
	"handled_by" uuid,
	CONSTRAINT "scan_event_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "scan_event_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "scan_event_terminalId_seq_unique" UNIQUE("terminal_id","seq")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"token" text NOT NULL,
	"user_id" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"ip_address" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "shift" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"start_minute" integer NOT NULL,
	"end_minute" integer NOT NULL,
	"break_start_minute" integer,
	"break_minutes" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "shift_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "shift_workspaceId_name_unique" UNIQUE("workspace_id","name"),
	CONSTRAINT "shift_minutes" CHECK ("shift"."start_minute" between 0 and 1439 and "shift"."end_minute" between 0 and 1439 and "shift"."start_minute" <> "shift"."end_minute"),
	CONSTRAINT "shift_break" CHECK ("shift"."break_minutes" between 0 and 240)
);
--> statement-breakpoint
CREATE TABLE "station" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"current_order_id" uuid,
	"archived_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "station_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "station_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "station_workspaceId_code_unique" UNIQUE("workspace_id","code")
);
--> statement-breakpoint
CREATE TABLE "station_lot" (
	"workspace_id" uuid NOT NULL,
	"station_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"lot_id" uuid NOT NULL,
	"loaded_at" timestamp with time zone NOT NULL,
	"loaded_by" uuid,
	CONSTRAINT "station_lot_station_id_item_id_pk" PRIMARY KEY("station_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "terminal" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"line_id" uuid NOT NULL,
	"station_id" uuid,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"last_seq" bigint DEFAULT 0 NOT NULL,
	"last_seen_at" timestamp with time zone,
	"paired_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "terminal_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "terminal_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "terminal_station" CHECK (("terminal"."kind" = 'station') = ("terminal"."station_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "unit" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"work_order_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"serial" text NOT NULL,
	"status" text DEFAULT 'waiting' NOT NULL,
	"next_seq" integer,
	"rework_count" integer DEFAULT 0 NOT NULL,
	"had_defect" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	CONSTRAINT "unit_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "unit_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "unit_workspaceId_serial_unique" UNIQUE("workspace_id","serial"),
	CONSTRAINT "unit_workOrderId_number_unique" UNIQUE("work_order_id","number"),
	CONSTRAINT "unit_state" CHECK (case "unit"."status"
        when 'waiting' then "unit"."next_seq" is not null and "unit"."finished_at" is null
        when 'in_process' then "unit"."next_seq" is not null and "unit"."finished_at" is null
        when 'in_repair' then "unit"."finished_at" is null
        else "unit"."next_seq" is null and "unit"."finished_at" is not null
      end)
);
--> statement-breakpoint
CREATE TABLE "unit_event" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"work_order_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"step_seq" integer,
	"station_id" uuid,
	"attempt" integer,
	"member_id" uuid,
	"scan_event_id" uuid,
	"note" text,
	"at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "unit_event_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "unit_event_scanEventId_unique" UNIQUE("scan_event_id"),
	CONSTRAINT "unit_event_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "unit_event_once" UNIQUE("unit_id","step_seq","attempt")
);
--> statement-breakpoint
CREATE TABLE "unit_material" (
	"workspace_id" uuid NOT NULL,
	"unit_id" uuid NOT NULL,
	"lot_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"step_seq" integer NOT NULL,
	"station_id" uuid NOT NULL,
	"qty" numeric(20, 6) NOT NULL,
	"at" timestamp with time zone NOT NULL,
	CONSTRAINT "unit_material_unit_id_lot_id_step_seq_pk" PRIMARY KEY("unit_id","lot_id","step_seq")
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"email_verified" boolean DEFAULT false NOT NULL,
	"image" text,
	"is_anonymous" boolean DEFAULT false,
	"locale" text DEFAULT 'en' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email")
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_order" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"item_id" uuid NOT NULL,
	"line_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	"due_date" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"bom_version" integer,
	"routing_version" integer,
	"rework_limit" integer,
	"created_by" uuid,
	"released_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"released_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"closed_at" timestamp with time zone,
	CONSTRAINT "work_order_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "work_order_workspaceId_id_unique" UNIQUE("workspace_id","id"),
	CONSTRAINT "work_order_workspaceId_code_unique" UNIQUE("workspace_id","code"),
	CONSTRAINT "work_order_qty" CHECK ("work_order"."qty" between 1 and 5000),
	CONSTRAINT "work_order_status" CHECK ("work_order"."status" in ('draft','released','completed','closed')),
	CONSTRAINT "work_order_due" CHECK ("work_order"."due_date" ~ '^\d{4}-\d{2}-\d{2}$')
);
--> statement-breakpoint
CREATE TABLE "work_order_material" (
	"id" uuid DEFAULT uuidv7() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"work_order_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"item_code" text NOT NULL,
	"item_name" text NOT NULL,
	"unit" text NOT NULL,
	"qty_per_unit" numeric(20, 6) NOT NULL,
	"qty_required" numeric(20, 4) NOT NULL,
	"step_seq" integer,
	CONSTRAINT "work_order_material_id_pk" PRIMARY KEY("id"),
	CONSTRAINT "work_order_material_workOrderId_itemId_unique" UNIQUE("work_order_id","item_id")
);
--> statement-breakpoint
CREATE TABLE "work_order_step" (
	"workspace_id" uuid NOT NULL,
	"work_order_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"cycle_seconds" integer NOT NULL,
	CONSTRAINT "work_order_step_work_order_id_seq_pk" PRIMARY KEY("work_order_id","seq")
);
--> statement-breakpoint
CREATE TABLE "work_order_step_station" (
	"workspace_id" uuid NOT NULL,
	"work_order_id" uuid NOT NULL,
	"seq" integer NOT NULL,
	"station_id" uuid NOT NULL,
	CONSTRAINT "work_order_step_station_work_order_id_seq_station_id_pk" PRIMARY KEY("work_order_id","seq","station_id")
);
--> statement-breakpoint
CREATE TABLE "workspace" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"timezone" text NOT NULL,
	"is_demo" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workspace_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bom" ADD CONSTRAINT "bom_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bom" ADD CONSTRAINT "bom_workspace_id_item_id_item_workspace_id_id_fk" FOREIGN KEY ("workspace_id","item_id") REFERENCES "public"."item"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bom_line" ADD CONSTRAINT "bom_line_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bom_line" ADD CONSTRAINT "bom_line_workspace_id_bom_id_bom_workspace_id_id_fk" FOREIGN KEY ("workspace_id","bom_id") REFERENCES "public"."bom"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bom_line" ADD CONSTRAINT "bom_line_workspace_id_component_id_item_workspace_id_id_fk" FOREIGN KEY ("workspace_id","component_id") REFERENCES "public"."item"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "defect" ADD CONSTRAINT "defect_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "defect" ADD CONSTRAINT "defect_workspace_id_unit_id_unit_workspace_id_id_fk" FOREIGN KEY ("workspace_id","unit_id") REFERENCES "public"."unit"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "defect" ADD CONSTRAINT "defect_workspace_id_defect_code_id_defect_code_workspace_id_id_fk" FOREIGN KEY ("workspace_id","defect_code_id") REFERENCES "public"."defect_code"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "defect" ADD CONSTRAINT "defect_workspace_id_unit_event_id_unit_event_workspace_id_id_fk" FOREIGN KEY ("workspace_id","unit_event_id") REFERENCES "public"."unit_event"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "defect_code" ADD CONSTRAINT "defect_code_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invite" ADD CONSTRAINT "invite_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invite" ADD CONSTRAINT "invite_workspace_id_member_id_member_workspace_id_id_fk" FOREIGN KEY ("workspace_id","member_id") REFERENCES "public"."member"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "item" ADD CONSTRAINT "item_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "line" ADD CONSTRAINT "line_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot" ADD CONSTRAINT "lot_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lot" ADD CONSTRAINT "lot_workspace_id_item_id_item_workspace_id_id_fk" FOREIGN KEY ("workspace_id","item_id") REFERENCES "public"."item"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "member" ADD CONSTRAINT "member_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pairing_code" ADD CONSTRAINT "pairing_code_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "pairing_code" ADD CONSTRAINT "pairing_code_workspace_id_line_id_line_workspace_id_id_fk" FOREIGN KEY ("workspace_id","line_id") REFERENCES "public"."line"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing" ADD CONSTRAINT "routing_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing" ADD CONSTRAINT "routing_workspace_id_item_id_item_workspace_id_id_fk" FOREIGN KEY ("workspace_id","item_id") REFERENCES "public"."item"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing" ADD CONSTRAINT "routing_workspace_id_line_id_line_workspace_id_id_fk" FOREIGN KEY ("workspace_id","line_id") REFERENCES "public"."line"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_step" ADD CONSTRAINT "routing_step_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_step" ADD CONSTRAINT "routing_step_workspace_id_routing_id_routing_workspace_id_id_fk" FOREIGN KEY ("workspace_id","routing_id") REFERENCES "public"."routing"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_step_material" ADD CONSTRAINT "routing_step_material_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_step_material" ADD CONSTRAINT "routing_step_material_workspace_id_step_id_routing_step_workspace_id_id_fk" FOREIGN KEY ("workspace_id","step_id") REFERENCES "public"."routing_step"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_step_material" ADD CONSTRAINT "routing_step_material_workspace_id_item_id_item_workspace_id_id_fk" FOREIGN KEY ("workspace_id","item_id") REFERENCES "public"."item"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_step_station" ADD CONSTRAINT "routing_step_station_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_step_station" ADD CONSTRAINT "routing_step_station_workspace_id_step_id_routing_step_workspace_id_id_fk" FOREIGN KEY ("workspace_id","step_id") REFERENCES "public"."routing_step"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "routing_step_station" ADD CONSTRAINT "routing_step_station_workspace_id_station_id_station_workspace_id_id_fk" FOREIGN KEY ("workspace_id","station_id") REFERENCES "public"."station"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_event" ADD CONSTRAINT "scan_event_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_event" ADD CONSTRAINT "scan_event_workspace_id_terminal_id_terminal_workspace_id_id_fk" FOREIGN KEY ("workspace_id","terminal_id") REFERENCES "public"."terminal"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_event" ADD CONSTRAINT "scan_event_workspace_id_unit_id_unit_workspace_id_id_fk" FOREIGN KEY ("workspace_id","unit_id") REFERENCES "public"."unit"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "scan_event" ADD CONSTRAINT "scan_event_workspace_id_station_id_station_workspace_id_id_fk" FOREIGN KEY ("workspace_id","station_id") REFERENCES "public"."station"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "shift" ADD CONSTRAINT "shift_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station" ADD CONSTRAINT "station_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station" ADD CONSTRAINT "station_workspace_id_line_id_line_workspace_id_id_fk" FOREIGN KEY ("workspace_id","line_id") REFERENCES "public"."line"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station_lot" ADD CONSTRAINT "station_lot_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station_lot" ADD CONSTRAINT "station_lot_workspace_id_station_id_station_workspace_id_id_fk" FOREIGN KEY ("workspace_id","station_id") REFERENCES "public"."station"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station_lot" ADD CONSTRAINT "station_lot_workspace_id_item_id_item_workspace_id_id_fk" FOREIGN KEY ("workspace_id","item_id") REFERENCES "public"."item"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "station_lot" ADD CONSTRAINT "station_lot_workspace_id_lot_id_lot_workspace_id_id_fk" FOREIGN KEY ("workspace_id","lot_id") REFERENCES "public"."lot"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terminal" ADD CONSTRAINT "terminal_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terminal" ADD CONSTRAINT "terminal_workspace_id_line_id_line_workspace_id_id_fk" FOREIGN KEY ("workspace_id","line_id") REFERENCES "public"."line"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "terminal" ADD CONSTRAINT "terminal_workspace_id_station_id_station_workspace_id_id_fk" FOREIGN KEY ("workspace_id","station_id") REFERENCES "public"."station"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit" ADD CONSTRAINT "unit_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit" ADD CONSTRAINT "unit_workspace_id_work_order_id_work_order_workspace_id_id_fk" FOREIGN KEY ("workspace_id","work_order_id") REFERENCES "public"."work_order"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit" ADD CONSTRAINT "unit_workspace_id_line_id_line_workspace_id_id_fk" FOREIGN KEY ("workspace_id","line_id") REFERENCES "public"."line"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_event" ADD CONSTRAINT "unit_event_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_event" ADD CONSTRAINT "unit_event_workspace_id_unit_id_unit_workspace_id_id_fk" FOREIGN KEY ("workspace_id","unit_id") REFERENCES "public"."unit"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_event" ADD CONSTRAINT "unit_event_workspace_id_member_id_member_workspace_id_id_fk" FOREIGN KEY ("workspace_id","member_id") REFERENCES "public"."member"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_event" ADD CONSTRAINT "unit_event_workspace_id_station_id_station_workspace_id_id_fk" FOREIGN KEY ("workspace_id","station_id") REFERENCES "public"."station"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_material" ADD CONSTRAINT "unit_material_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_material" ADD CONSTRAINT "unit_material_workspace_id_unit_id_unit_workspace_id_id_fk" FOREIGN KEY ("workspace_id","unit_id") REFERENCES "public"."unit"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_material" ADD CONSTRAINT "unit_material_workspace_id_lot_id_lot_workspace_id_id_fk" FOREIGN KEY ("workspace_id","lot_id") REFERENCES "public"."lot"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "unit_material" ADD CONSTRAINT "unit_material_workspace_id_station_id_station_workspace_id_id_fk" FOREIGN KEY ("workspace_id","station_id") REFERENCES "public"."station"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order" ADD CONSTRAINT "work_order_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order" ADD CONSTRAINT "work_order_workspace_id_item_id_item_workspace_id_id_fk" FOREIGN KEY ("workspace_id","item_id") REFERENCES "public"."item"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order" ADD CONSTRAINT "work_order_workspace_id_line_id_line_workspace_id_id_fk" FOREIGN KEY ("workspace_id","line_id") REFERENCES "public"."line"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order_material" ADD CONSTRAINT "work_order_material_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order_material" ADD CONSTRAINT "work_order_material_workspace_id_work_order_id_work_order_workspace_id_id_fk" FOREIGN KEY ("workspace_id","work_order_id") REFERENCES "public"."work_order"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order_material" ADD CONSTRAINT "work_order_material_workspace_id_item_id_item_workspace_id_id_fk" FOREIGN KEY ("workspace_id","item_id") REFERENCES "public"."item"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order_step" ADD CONSTRAINT "work_order_step_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order_step" ADD CONSTRAINT "work_order_step_workspace_id_work_order_id_work_order_workspace_id_id_fk" FOREIGN KEY ("workspace_id","work_order_id") REFERENCES "public"."work_order"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order_step_station" ADD CONSTRAINT "work_order_step_station_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order_step_station" ADD CONSTRAINT "work_order_step_station_work_order_id_seq_work_order_step_work_order_id_seq_fk" FOREIGN KEY ("work_order_id","seq") REFERENCES "public"."work_order_step"("work_order_id","seq") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_order_step_station" ADD CONSTRAINT "work_order_step_station_workspace_id_station_id_station_workspace_id_id_fk" FOREIGN KEY ("workspace_id","station_id") REFERENCES "public"."station"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "account_user_id_index" ON "account" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "audit_log_workspace_id_at_index" ON "audit_log" USING btree ("workspace_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "bom_one_active" ON "bom" USING btree ("item_id") WHERE "bom"."status" = 'active';--> statement-breakpoint
CREATE INDEX "defect_line" ON "defect" USING btree ("line_id","found_at");--> statement-breakpoint
CREATE INDEX "defect_unit_id_index" ON "defect" USING btree ("unit_id");--> statement-breakpoint
CREATE UNIQUE INDEX "defect_one_open" ON "defect" USING btree ("unit_id") WHERE "defect"."resolution" = 'open';--> statement-breakpoint
CREATE INDEX "lot_item_id_index" ON "lot" USING btree ("item_id");--> statement-breakpoint
CREATE INDEX "member_user_id_index" ON "member" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "routing_one_active" ON "routing" USING btree ("item_id","line_id") WHERE "routing"."status" = 'active';--> statement-breakpoint
CREATE INDEX "scan_event_unit" ON "scan_event" USING btree ("unit_id");--> statement-breakpoint
CREATE INDEX "scan_event_held" ON "scan_event" USING btree ("unit_id","occurred_at") WHERE "scan_event"."outcome" = 'held';--> statement-breakpoint
CREATE INDEX "scan_event_attention" ON "scan_event" USING btree ("workspace_id","received_at") WHERE "scan_event"."outcome" <> 'accepted' and "scan_event"."handled_at" is null;--> statement-breakpoint
CREATE INDEX "scan_event_line_id_occurred_at_index" ON "scan_event" USING btree ("line_id","occurred_at");--> statement-breakpoint
CREATE INDEX "session_user_id_index" ON "session" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "station_line_id_index" ON "station" USING btree ("line_id");--> statement-breakpoint
CREATE INDEX "terminal_station_id_index" ON "terminal" USING btree ("station_id");--> statement-breakpoint
CREATE INDEX "unit_finished" ON "unit" USING btree ("line_id","finished_at");--> statement-breakpoint
CREATE INDEX "unit_wip" ON "unit" USING btree ("work_order_id","status","next_seq");--> statement-breakpoint
CREATE INDEX "unit_event_history" ON "unit_event" USING btree ("unit_id","at");--> statement-breakpoint
CREATE INDEX "unit_event_line" ON "unit_event" USING btree ("line_id","at");--> statement-breakpoint
CREATE INDEX "unit_event_station" ON "unit_event" USING btree ("station_id","at");--> statement-breakpoint
CREATE INDEX "unit_material_lot_id_index" ON "unit_material" USING btree ("lot_id");--> statement-breakpoint
CREATE INDEX "verification_identifier_index" ON "verification" USING btree ("identifier");--> statement-breakpoint
CREATE INDEX "work_order_workspace_id_line_id_status_index" ON "work_order" USING btree ("workspace_id","line_id","status");--> statement-breakpoint
CREATE INDEX "work_order_step_station_station_id_index" ON "work_order_step_station" USING btree ("station_id");