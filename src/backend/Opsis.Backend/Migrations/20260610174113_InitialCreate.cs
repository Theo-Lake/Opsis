using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Opsis.Backend.Migrations
{
    /// <inheritdoc />
    public partial class InitialCreate : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "CpuReadings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    Timestamp = table.Column<DateTime>(type: "TEXT", nullable: false),
                    Usage = table.Column<float>(type: "REAL", nullable: false),
                    Status = table.Column<string>(type: "TEXT", nullable: false),
                    Temperature = table.Column<float>(type: "REAL", nullable: false),
                    TemperatureStatus = table.Column<string>(type: "TEXT", nullable: false),
                    AverageClock = table.Column<float>(type: "REAL", nullable: false),
                    Voltage = table.Column<float>(type: "REAL", nullable: false),
                    PowerDraw = table.Column<float>(type: "REAL", nullable: false),
                    FanSpeed = table.Column<float>(type: "REAL", nullable: false),
                    IsThrottling = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_CpuReadings", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "GpuReadings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    Timestamp = table.Column<DateTime>(type: "TEXT", nullable: false),
                    Usage = table.Column<float>(type: "REAL", nullable: false),
                    Status = table.Column<string>(type: "TEXT", nullable: false),
                    Temperature = table.Column<float>(type: "REAL", nullable: false),
                    TemperatureStatus = table.Column<string>(type: "TEXT", nullable: false),
                    ClockSpeed = table.Column<float>(type: "REAL", nullable: false),
                    PowerDraw = table.Column<float>(type: "REAL", nullable: false),
                    VRamUsage = table.Column<float>(type: "REAL", nullable: false),
                    VRamTotal = table.Column<float>(type: "REAL", nullable: false),
                    VRamUsagePercent = table.Column<float>(type: "REAL", nullable: false),
                    IsVRamPressure = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_GpuReadings", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "ProcessReadings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    Timestamp = table.Column<DateTime>(type: "TEXT", nullable: false),
                    Pid = table.Column<int>(type: "INTEGER", nullable: false),
                    Name = table.Column<string>(type: "TEXT", nullable: false),
                    Path = table.Column<string>(type: "TEXT", nullable: false),
                    CpuUsage = table.Column<float>(type: "REAL", nullable: false),
                    RamUsage = table.Column<float>(type: "REAL", nullable: false),
                    GpuUsage = table.Column<float>(type: "REAL", nullable: false),
                    Priority = table.Column<string>(type: "TEXT", nullable: false),
                    ParentPid = table.Column<int>(type: "INTEGER", nullable: false),
                    ParentName = table.Column<string>(type: "TEXT", nullable: false),
                    IsSigned = table.Column<bool>(type: "INTEGER", nullable: false),
                    RiskScore = table.Column<float>(type: "REAL", nullable: false),
                    IsSuspicious = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ProcessReadings", x => x.Id);
                });

            migrationBuilder.CreateTable(
                name: "RamReadings",
                columns: table => new
                {
                    Id = table.Column<int>(type: "INTEGER", nullable: false)
                        .Annotation("Sqlite:Autoincrement", true),
                    Timestamp = table.Column<DateTime>(type: "TEXT", nullable: false),
                    TotalGb = table.Column<float>(type: "REAL", nullable: false),
                    UsedGb = table.Column<float>(type: "REAL", nullable: false),
                    AvailableGb = table.Column<float>(type: "REAL", nullable: false),
                    UsagePercentage = table.Column<float>(type: "REAL", nullable: false),
                    Pressure = table.Column<string>(type: "TEXT", nullable: false),
                    PageFileUsedGb = table.Column<float>(type: "REAL", nullable: false),
                    PageFileTotalGb = table.Column<float>(type: "REAL", nullable: false),
                    PageFileUsedPercentage = table.Column<float>(type: "REAL", nullable: false),
                    PageFileAvailableGb = table.Column<float>(type: "REAL", nullable: false),
                    IsPageFileActive = table.Column<bool>(type: "INTEGER", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_RamReadings", x => x.Id);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "CpuReadings");

            migrationBuilder.DropTable(
                name: "GpuReadings");

            migrationBuilder.DropTable(
                name: "ProcessReadings");

            migrationBuilder.DropTable(
                name: "RamReadings");
        }
    }
}
