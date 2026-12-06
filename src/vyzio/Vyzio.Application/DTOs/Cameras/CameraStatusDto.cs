using Vyzio.Core.Common;
using Vyzio.Core.Entities;

namespace Vyzio.Application.DTOs.Cameras;

public sealed record CameraStatusDto(
    string CameraId,
    string DisplayName,
    string Status,
    string ValidationState,
    bool Connected,
    bool PreviewAvailable,
    bool NeedsAttention,
    string? Guidance,
    DateTimeOffset? LastReachabilityCheckAt,
    DateTimeOffset? LastSuccessfulFrameAt)
{
    public static CameraStatusDto From(Camera camera, string? guidanceOverride = null)
    {
        var status = StatusOf(camera);
        var connected = string.Equals(status, "online", StringComparison.OrdinalIgnoreCase);
        var previewAvailable = camera.LastSuccessfulFrameAt.HasValue;
        var needsAttention = !connected || !camera.IsEnabled || camera.ValidationState == CameraValidationState.Draft;

        return new CameraStatusDto(
            camera.Id,
            camera.DisplayName,
            status,
            SnakeCaseEnum.ToSnakeCase(camera.ValidationState),
            connected,
            previewAvailable,
            needsAttention,
                guidanceOverride ?? BuildGuidance(camera, connected, previewAvailable),
            camera.LastReachabilityCheckAt,
            camera.LastSuccessfulFrameAt);
    }

    // "To set up" is the camera's only status until its stream first works (ADR-04).
    public static string StatusOf(Camera camera)
        => camera.ValidationState == CameraValidationState.ToSetUp
            ? SnakeCaseEnum.ToSnakeCase(CameraValidationState.ToSetUp)
            : camera.Status;

    private static string? BuildGuidance(Camera camera, bool connected, bool previewAvailable)
    {
        if (camera.ValidationState == CameraValidationState.PendingRemoval)
        {
            return "Suppression en attente. Appliquez la configuration pour finaliser le retrait dans Frigate.";
        }

        if (camera.ValidationState == CameraValidationState.ToSetUp)
        {
            return "Caméra à configurer : son flux vidéo n'a pas encore fonctionné. Lancez « Rechercher » sous « Capacités » ou choisissez son flux.";
        }

        if (camera.ValidationState == CameraValidationState.Draft)
        {
            if (camera.StreamBinding is null)
            {
                return "Configuration incomplete. Choisissez comment Vyzio lit le flux video, puis lancez la verification.";
            }

            return "Configuration incomplete. Verifiez le flux avant d'appliquer la configuration.";
        }

        if (string.Equals(camera.Status, "config_error", StringComparison.OrdinalIgnoreCase))
        {
            return "Frigate n'a pas pu appliquer la configuration generee pour cette camera.";
        }

        if (string.Equals(camera.Status, "degraded", StringComparison.OrdinalIgnoreCase))
        {
            return "La camera repond sur le reseau, mais le flux n'a pas pu etre confirme.";
        }

        if (!connected)
        {
            return "Camera injoignable. Verifiez l'acces reseau et les parametres du flux.";
        }

        if (!previewAvailable)
        {
            return "Camera connectee, mais aucun apercu recent n'est encore disponible.";
        }

        return "Camera connectee et prete.";
    }
}
