FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY NearEarth.Api.csproj ./
RUN dotnet restore NearEarth.Api.csproj
COPY . .
RUN dotnet publish NearEarth.Api.csproj --configuration Release --no-restore --output /publish

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /publish ./
EXPOSE 8080
ENTRYPOINT ["dotnet", "NearEarth.Api.dll"]
